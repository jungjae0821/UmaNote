// 캐시 없이 새로 빌드해 띄운 서버로 화면을 열고, 서버 로그의 "[umanote] … 불러오기 실패"를 모두 실패로 잡는다.
// 화면은 자료를 못 읽어도 빈 값·저장된 값으로 멀쩡히 뜨기 때문에, 운영 사이트만 봐서는 이런 실패를 알 수 없다.
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { errorText, pool } from "./report.mjs";

const NEXT = "node_modules/next/dist/bin/next";
const ERROR_MARKERS = ["Application error", "Unhandled Runtime Error", "Internal Server Error", "화면을 그리는 중에 문제가 생겼습니다"];

export const STATIC_PAGES = [
  ["/", "진행 중인 컨텐츠"],
  ["/notices", "공지사항"],
  ["/futures", "미래시"],
  ["/events", "이벤트"],
  ["/characters", "도감"],
  ["/shop", "패키지"],
  ["/birthdays", "생일달력"],
  ["/calculator", "사료계산기"],
  ["/simulator", "가챠 시뮬레이터"],
  ["/simulator?lane=support", "가챠 시뮬레이터"],
  ["/simulator?lane=stepup", "가챠 시뮬레이터"],
  ["/support-compare", "서포트 비교"],
  ["/sync", "데이터 옮기기"],
];
const APIS = ["/api/now", "/api/search?q=a", "/api/skills", "/api/notices/latest", "/api/notices/maintenance"];
/** 이벤트 종류별로 사이트맵에 있어야 할 최소 상세 화면 수 */
const EVENT_KINDS = { cm: 40, loh: 12, legend: 40, masters: 8 };

const h1Of = (html) => html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "").trim() ?? "";

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  return { status: res.status, body: await res.text() };
}

export async function checkHtml(report, group, base, url, expectH1) {
  try {
    const { status, body } = await get(base + url);
    const h1 = h1Of(body);
    const marker = ERROR_MARKERS.find((m) => body.includes(m));
    if (status !== 200 || marker || (expectH1 ? !h1.includes(expectH1) : !h1)) report.fail(group, url, `status ${status}, h1 "${h1}"${marker ? `, "${marker}"` : ""}`, "page");
    return body;
  } catch (e) {
    report.fail(group, url, errorText(e));
    return "";
  }
}

export async function sitemapPaths(base) {
  const { status, body } = await get(`${base}/sitemap.xml`);
  if (status !== 200) throw new Error(`sitemap.xml ${status}`);
  return [...body.matchAll(/<loc>https?:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
}

/** 카드가 수백 장이라 한 번에 1/8씩 본다. 6시간마다 다음 묶음으로 넘어가 이틀이면 모두 본다 */
export const slice = (paths, now = Date.now()) => paths.filter((_, i) => i % 8 === Math.floor(now / 21_600_000) % 8);

/** 로그에서 자료 실패를 이름별로 모은다 */
export function dataFailures(log) {
  const found = new Map();
  for (const line of log.split("\n")) {
    const m = line.match(/\[umanote\] (.+?)(?: 불러오기)? 실패: ?(.*)/);
    if (!m) continue;
    const hit = found.get(m[1]) ?? { count: 0, detail: m[2] };
    hit.count++;
    found.set(m[1], hit);
  }
  return found;
}

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

export async function run(report, { root }) {
  // 예전 자료 캐시가 남아 있으면 지금 못 읽는 자료도 읽은 것처럼 보인다
  await fs.rm(path.join(root, ".next"), { recursive: true, force: true });
  let log = "";
  const start = (...args) => {
    const child = spawn(process.execPath, [NEXT, ...args], { cwd: root, env: { ...process.env, VERCEL: "", NEXT_TELEMETRY_DISABLED: "1" } });
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    return child;
  };
  const code = await new Promise((resolve) => start("build").on("exit", resolve));
  if (code !== 0) return report.fail("빌드", "next build", log.slice(-1500), "page");
  report.ok("빌드", "next build");

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const server = start("start", "-p", String(port), "-H", "127.0.0.1");
  const before = report.checks.filter((c) => !c.ok).length;
  try {
    for (let i = 0; ; i++) {
      if (await get(`${base}/api/now`).then((r) => r.status === 200, () => false)) break;
      if (i === 60) throw new Error("서버가 뜨지 않음");
      await new Promise((r) => setTimeout(r, 500));
    }
    for (const [url, h1] of STATIC_PAGES) await checkHtml(report, "새 빌드", base, url, h1);
    for (const url of APIS) {
      try {
        const { status, body } = await get(base + url);
        JSON.parse(body);
        if (status !== 200) throw new Error(`status ${status}`);
      } catch (e) {
        report.fail("새 빌드", url, errorText(e), "page");
      }
    }
    if ((await get(`${base}/__none__`)).status !== 404) report.fail("새 빌드", "없는 주소", "404가 아님", "page");

    const paths = await sitemapPaths(base);
    const events = paths.filter((p) => p.startsWith("/events/"));
    const cards = paths.filter((p) => p.startsWith("/characters/"));
    for (const [kind, min] of Object.entries(EVENT_KINDS)) {
      const n = events.filter((p) => p.startsWith(`/events/${kind}-`)).length;
      if (n < min) report.fail("새 빌드", `${kind} 이벤트 수`, `${n}건, 최소 ${min}이어야 함`, "format");
    }
    if (cards.length < 670) report.fail("새 빌드", "카드 수", `${cards.length}건, 최소 670이어야 함`, "format");
    const today = slice(cards);
    await pool([...events, ...today], 4, (p) => checkHtml(report, "새 빌드", base, p));
    if (report.checks.filter((c) => !c.ok).length === before) report.ok("새 빌드", "화면", `고정 ${STATIC_PAGES.length}, 이벤트 ${events.length}, 카드 ${today.length}/${cards.length}`);
  } catch (e) {
    report.fail("새 빌드", "서버", errorText(e), "page");
  } finally {
    server.kill();
  }
  const failures = dataFailures(log);
  for (const [name, { count, detail }] of failures) report.fail("자료 실패 로그", name, `${detail} (${count}번)`);
  if (failures.size === 0) report.ok("자료 실패 로그", "없음");
}
