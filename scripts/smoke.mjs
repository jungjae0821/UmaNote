// 주요 화면이 깨지지 않고 뜨는지 빠르게 확인하는 스모크 검사.
// 개발 서버나 `npm run build && npm start`로 띄운 서버에 요청을 보내, 응답 코드와 화면 제목(h1)만 본다.
// 사용: npm run smoke            (기본 http://localhost:5640)
//       npm run smoke -- https://example.com
const base = (process.argv[2] ?? process.env.SMOKE_BASE ?? "http://localhost:5640").replace(/\/$/, "");

/** 고정 화면: 주소와 h1에 있어야 할 글자 */
const pages = [
  ["/", "진행 중인 컨텐츠"],
  ["/notices", "공지사항"],
  ["/futures", "미래시"],
  ["/events", "이벤트"],
  ["/characters", "도감"],
  ["/shop", "패키지"],
  ["/birthdays", "생일달력"],
  ["/calculator", "사료계산기"],
  ["/simulator", "가챠 시뮬레이터"],
];

const ERROR_MARKERS = ["Application error", "Unhandled Runtime Error", "Internal Server Error"];

async function get(path) {
  const res = await fetch(base + path, { redirect: "follow" });
  return { status: res.status, body: await res.text() };
}

const h1Of = (html) => html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "").trim() ?? "";

const failures = [];
function report(ok, label, detail) {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(label);
}

async function checkPage(path, expectH1) {
  try {
    const { status, body } = await get(path);
    const h1 = h1Of(body);
    const marker = ERROR_MARKERS.find((m) => body.includes(m));
    const ok = status === 200 && !marker && (expectH1 === null ? h1.length > 0 : h1.includes(expectH1));
    report(ok, path, ok ? h1 : `status ${status}, h1 "${h1}"${marker ? `, "${marker}"` : ""}`);
    return body;
  } catch (e) {
    report(false, path, String(e.cause?.code ?? e.message));
    return "";
  }
}

const bodies = {};
for (const [path, h1] of pages) bodies[path] = await checkPage(path, h1);

// 상세 화면: 실제로 있는 첫 링크를 따라간다(아이디를 고정해 두면 데이터가 바뀔 때 깨진다).
// 서포트 카드 목록은 브라우저에서 그려 HTML에 링크가 없으므로 통합 검색 결과에서 찾는다.
const firstLink = (text, re) => text.match(re)?.[1];
let searchBody = "";
try {
  searchBody = (await get(`/api/search?q=${encodeURIComponent("스")}`)).body;
} catch {}
const details = [
  firstLink(bodies["/events"], /href="(\/events\/[^"?#]+)"/),
  firstLink(searchBody, /"href":"(\/characters\/t[^"?#]+)"/),
  firstLink(searchBody, /"href":"(\/characters\/s[^"?#]+)"/),
];
for (const path of details) {
  if (path) await checkPage(path, null);
  else report(false, "상세 링크", "목록에서 상세 링크를 찾지 못함");
}

// API
for (const path of ["/api/now", "/api/search?q=a", "/api/skills"]) {
  try {
    const { status, body } = await get(path);
    let json = true;
    try { JSON.parse(body); } catch { json = false; }
    report(status === 200 && json, path, status === 200 && json ? "JSON" : `status ${status}`);
  } catch (e) {
    report(false, path, String(e.cause?.code ?? e.message));
  }
}

// 없는 주소는 404
try {
  const { status } = await get("/__smoke-not-found__");
  report(status === 404, "없는 주소 → 404", `status ${status}`);
} catch (e) {
  report(false, "없는 주소 → 404", String(e.cause?.code ?? e.message));
}

console.log(failures.length ? `\n${failures.length}개 실패 (${base})` : `\n모두 통과 (${base})`);
process.exit(failures.length ? 1 : 0);
