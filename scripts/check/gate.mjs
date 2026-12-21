// 자동 수정 PR에서 사람이 따로 봐야 할 변경을 골라 낸다. 결과는 PR 본문에 적는 참고용이며 머지를 막지 않는다(AUTOFIX.md 4).
// 수정한 브랜치가 이 파일을 바꿔 통과하지 못하게, 반드시 main에 있는 것을 꺼내 쓴다:
//   git show origin/main:scripts/check/gate.mjs > /tmp/gate.mjs && node /tmp/gate.mjs
// 자동 머지한 PR을 되돌릴 때: node /tmp/gate.mjs --revert <머지 커밋>
import { execFileSync } from "node:child_process";

const BASE = "origin/main";
const MAX_LINES = 150; // 테스트를 뺀 추가+삭제 줄 수
/** 자동으로 고쳐도 되는 곳. 나머지는 모두 사람이 본다 */
const ALLOWED = [/^lib\/[\w.-]+\.ts$/, /^app\/(?!api\/).+\.(tsx?|css)$/, /^components\/.+\.(tsx?|css)$/, /^scripts\/(sync|extract|import)-[\w-]+\.(mjs|py)$/, /^tests\/.+$/];
/** 위에 들어도 사람이 봐야 하는 곳: 푸시, 저장소, 데이터 옮기기, 통계, 오류를 남기는 함수 */
const PROTECTED = [/^lib\/(push|redis|transfer|maintenancePush|fetchJson|site)\b/, /^app\/sync\//, /^app\/layout\.tsx$/, /^components\/PushToggle\.tsx$/];

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20 }).trim();
const reasons = [];
git("fetch", "-q", "origin", "main");

const revert = process.argv.indexOf("--revert");
if (revert > 0) {
  const sha = process.argv[revert + 1] ?? "";
  if (!/^[0-9a-f]{7,40}$/.test(sha)) throw new Error("--revert 뒤에 머지 커밋을 적어야 함");
  git("merge-base", "--is-ancestor", sha, BASE);
  if (!/auto-fix/.test(git("log", "-1", "--format=%B", sha))) reasons.push("자동 수정 PR의 머지 커밋이 아님");
  // 되돌린 변경이 그 머지의 정확한 반대인지 본다 (그 사이 main에 들어온 다른 커밋은 상관없다)
  const id = (...range) => execFileSync("git", ["patch-id", "--stable"], { input: execFileSync("git", ["diff", "--full-index", ...range]), encoding: "utf8" }).split(" ")[0];
  if (id(`${sha}^1`, sha) !== id("HEAD", BASE)) reasons.push("머지한 변경을 정확히 되돌린 것이 아님");
} else {
  if (git("merge-base", BASE, "HEAD") !== git("rev-parse", BASE)) reasons.push("최신 main 위에 있지 않음");
  const rows = git("diff", "--numstat", "--no-renames", BASE, "HEAD").split("\n").filter(Boolean).map((l) => l.split("\t"));
  if (rows.length === 0) reasons.push("바뀐 것이 없음");
  let lines = 0;
  let testsAdded = 0;
  for (const [add, del, file] of rows) {
    if (!ALLOWED.some((re) => re.test(file)) || PROTECTED.some((re) => re.test(file))) reasons.push(`사람이 봐야 하는 파일: ${file}`);
    if (file.startsWith("tests/")) {
      testsAdded += Number(add) || 0;
      if (Number(del) > 0) reasons.push(`기존 테스트를 고치거나 지움: ${file}`);
    } else lines += (Number(add) || 0) + (Number(del) || 0);
  }
  if (testsAdded === 0) reasons.push("고친 오류를 잡는 테스트가 없음");
  if (lines > MAX_LINES) reasons.push(`변경이 큼: ${lines}줄 (최대 ${MAX_LINES})`);
  const added = git("diff", "--no-renames", "-U0", BASE, "HEAD").split("\n").filter((l) => /^\+(?!\+\+)/.test(l));
  if (added.some((l) => /@ts-(ignore|nocheck|expect-error)|\b(test|it|describe)\.(skip|todo|only)\b|\bskip:\s*true/.test(l))) reasons.push("검사를 건너뛰는 표시를 넣음");
  if (git("diff", BASE, "HEAD", "--", "lib", "app").split("\n").some((l) => /^-(?!--).*logFailure\(/.test(l))) reasons.push("실패를 알리는 logFailure를 지우거나 바꿈");
}
if (git("status", "--porcelain")) reasons.push("커밋하지 않은 변경이 있음");

console.log(reasons.length ? `자동 머지 불가\n${reasons.map((r) => `- ${r}`).join("\n")}` : "자동 머지 가능");
process.exit(reasons.length ? 1 : 0);
