// 스냅샷 갱신 스크립트를 임시 폴더에서 실제로 돌려 본다. 저장소의 lib/data는 건드리지 않는다.
// 순서는 scripts/oracle/uma-note-sync와 같다.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { errorText } from "./report.mjs";

const SHEET_XLSX = "https://docs.google.com/spreadsheets/d/19NUeKGgrOprVmuYos0m6I6Bx0Q_JqtHi6aLGqnlLnvA/export?format=xlsx";
const MASTER_MDB = "https://raw.githubusercontent.com/SimpleSandman/UmaMusumeMetaMasterMDB/master/master/master.mdb";
const PYTHON = process.platform === "win32" ? "python" : "python3";

const exec = (cmd, args, cwd) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: 10 * 60_000, maxBuffer: 32 << 20, env: { ...process.env, PYTHONUTF8: "1" } }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout}\n${stderr}`.trim(), err }));
  });

async function download(url, file) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
}

/** 확인 날짜·엑셀 해시를 뺀 내용. 서버의 갱신 작업도 이 둘만 바뀐 파일은 올리지 않는다 */
const content = (json) => JSON.stringify({ ...json, checkedAt: undefined, workbookSha256: undefined });

/** 스냅샷마다 줄어들면 안 되는 목록의 크기 */
function sizes(json) {
  const out = {};
  for (const [k, v] of Object.entries(json)) {
    if (["evidence", "sources"].includes(k)) continue;
    if (Array.isArray(v)) out[k] = v.length;
    else if (v && typeof v === "object") out[k] = Object.keys(v).length;
  }
  return out;
}

export async function run(report, { root }) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "uma-sync-"));
  try {
    for (const name of ["lib", "scripts", "tests", "app", "components", "package.json"]) await fs.cp(path.join(root, name), path.join(tmp, name), { recursive: true });
    await fs.symlink(path.join(root, "node_modules"), path.join(tmp, "node_modules"), "junction");
    const dl = path.join(tmp, "dl");
    await fs.mkdir(dl);
    const node = (file, ...args) => () => exec(process.execPath, [`scripts/${file}`, ...args], tmp);
    const steps = [
      ["보상 시트", "sheetRewards.json", async () => {
        await download(SHEET_XLSX, path.join(dl, "rewards.xlsx"));
        return exec(PYTHON, ["-I", "scripts/import-sheet-rewards.py", path.join(dl, "rewards.xlsx")], tmp);
      }],
      ["일본 마스터 DB", "eventMaster.json", async () => {
        await download(MASTER_MDB, path.join(dl, "master.mdb"));
        return node("extract-event-rewards.mjs", path.join(dl, "master.mdb"))();
      }],
      ["운영 공지 보상", "operatorRewards.json", node("sync-operator-rewards.mjs")],
      ["보상 목록", "rewards.json", node("sync-rewards.mjs")],
      ["패키지", "shop.json", node("sync-shop.mjs")],
      ["이벤트 배너", "eventBanners.json", node("sync-event-banners.mjs")],
      ["카페 스케줄 공지", "krSchedule.json", node("sync-kr-schedule.mjs")],
      ["챔미 추천", "cmPicks.json", node("sync-cm-picks.mjs")],
      ["영상", "victoryShorts.json", node("sync-videos.mjs")],
    ];
    const read = async (file) => JSON.parse(await fs.readFile(path.join(tmp, "lib/data", file), "utf8"));
    const stale = [];
    for (const [name, file, step] of steps) {
      try {
        const old = await read(file);
        const before = sizes(old);
        const r = await step();
        if (!r.ok) {
          report.fail("갱신", name, r.out.slice(-1200) || errorText(r.err));
          continue;
        }
        // 공지에 있는 픽업이 미래시에 없으면 날짜를 못 맞춘 것이다. gametora 자료를 기다리는 일이 많아 알리기만 한다
        const missed = r.out.split("\n").filter((l) => /^\s+배너 못 찾음 /.test(l));
        if (missed.length) report.fail("갱신", `${name} 대조`, missed.join("\n"), "ops");
        const fresh = await read(file);
        const after = sizes(fresh);
        if (content(old) !== content(fresh)) stale.push(file);
        const shrunk = Object.entries(before).filter(([k, n]) => (after[k] ?? 0) < n * 0.95);
        if (shrunk.length) report.fail("갱신", name, `건수가 줄어듦: ${shrunk.map(([k, n]) => `${k} ${n} → ${after[k] ?? 0}`).join(", ")}`, "format");
        else report.ok("갱신", name, Object.entries(after).map(([k, n]) => `${k} ${n}`).join(", "));
      } catch (e) {
        report.fail("갱신", name, errorText(e));
      }
    }
    // 서버가 하루 4번(0·6·12·18시) 커밋하고 점검은 그 20분 뒤에 돌므로 차이가 없어야 한다.
    // 그 사이에 원본이 바뀌면 차이가 날 수 있다. 코드가 아니라 서버 쪽 문제라 ops로 나눈다
    if (stale.length) report.fail("갱신", "서버 갱신 반영", `main의 스냅샷이 최신 자료와 다름: ${stale.join(", ")}`, "ops");
    else report.ok("갱신", "서버 갱신 반영", "main이 최신 자료와 같음");
    // 서버의 갱신 작업은 새 자료로 테스트를 통과해야만 커밋한다. 여기서 막히면 자료가 조용히 멈춘다
    const files = (await fs.readdir(path.join(tmp, "tests"))).filter((f) => f.endsWith(".test.mts")).map((f) => `tests/${f}`);
    const t = await exec(process.execPath, ["--test", "--test-reporter=tap", ...files], tmp);
    if (t.ok) report.ok("갱신", "새 자료로 단위 테스트");
    else {
      const failed = t.out.split("\n").filter((l) => /^\s*not ok /.test(l) || /^\s+error:/.test(l)).join("\n");
      report.fail("갱신", "새 자료로 단위 테스트", failed || t.out.slice(-1200), "format");
    }
  } finally {
    // 윈도의 디렉터리 연결(junction)은 rm으로 못 지우는 경우가 있어 unlink를 먼저 쓴다
    await fs.unlink(path.join(tmp, "node_modules")).catch(() => fs.rm(path.join(tmp, "node_modules"), { force: true })).catch(() => {});
    // 연결을 먼저 끊지 못했으면 진짜 node_modules까지 지울 수 있으니 임시 폴더를 남겨 둔다
    if (!(await fs.lstat(path.join(tmp, "node_modules")).catch(() => null))) await fs.rm(tmp, { recursive: true, force: true });
  }
}
