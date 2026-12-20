// 서비스 전체 점검. 결과는 .audit/check.json에도 남긴다.
// 사용: npm run check                              모두 (10분 안팎)
//       npm run check -- sources server            일부만 (sources | server | browser | sync)
//       npm run check -- browser --site=<주소>     다른 서버
// 주의: server는 .next를 지우고 새로 빌드한다. 같은 폴더에서 개발 서버를 띄워 두고 돌리지 않는다.
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 프록시를 거쳐야 하는 환경(클라우드)에서는 Node의 fetch도 프록시를 쓰게 다시 띄운다
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1", NO_PROXY: process.env.NO_PROXY ?? "localhost,127.0.0.1" } });
  process.exit(r.status ?? 1);
}

const { createReport, errorText } = await import("./report.mjs");
const PARTS = ["sources", "server", "browser", "sync"];
const args = process.argv.slice(2);
const site = (args.find((a) => a.startsWith("--site="))?.slice(7) ?? "https://uma-note.xyz").replace(/\/$/, "");
const picked = args.filter((a) => !a.startsWith("--"));
const unknown = picked.filter((p) => !PARTS.includes(p));
if (unknown.length) throw new Error(`모르는 점검: ${unknown.join(", ")} (${PARTS.join(" | ")})`);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const report = createReport();
for (const part of PARTS.filter((p) => !picked.length || picked.includes(p))) {
  try {
    await (await import(`./${part}.mjs`)).run(report, { root, site });
  } catch (e) {
    report.fail(part, "점검 자체 오류", errorText(e), "ops");
  }
}

const failures = report.checks.filter((c) => !c.ok);
await fs.mkdir(path.join(root, ".audit"), { recursive: true });
await fs.writeFile(path.join(root, ".audit/check.json"), `${JSON.stringify({ at: new Date().toISOString(), site, total: report.checks.length, failures }, null, 1)}\n`);
console.log(failures.length ? `\n${report.checks.length}개 중 ${failures.length}개 실패\n${failures.map((f) => `- (${f.kind}) [${f.group}] ${f.name}`).join("\n")}` : `\n${report.checks.length}개 모두 통과`);
process.exit(failures.length ? 1 : 0);
