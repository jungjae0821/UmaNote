// 외부 자료를 화면과 같은 해석 함수로 읽어, 필요한 표가 있고 건수·날짜가 정상인지 본다.
// 하한(min)은 2026-12-21 건수의 80% 안팎이다. 자료는 쌓이기만 하므로 밑돌면 일부를 못 읽은 것이다.
// 통과시키려고 하한을 낮추지 않는다.
import { boardPosts, BOARDS, CAFE, parseBoard, postUrl } from "../../lib/cafeNotices.ts";
import { plannerFreePulls } from "../../lib/freePulls.ts";
import { parseGachaNotices } from "../../lib/jpGacha.ts";
import { articleText, isSchedulePost, parseSchedule } from "../../lib/krSchedule.ts";
import { plannerEditions, plannerRewardIncomes, plannerTable } from "../../lib/plannerEventSchedule.ts";
import { jewelPacksFromCsv, PACKAGE_GID, paidSelectFromCsv, BASE_SELECT_SCOPE, SHEET } from "../../lib/shopBuild.ts";
import { DHEE_SHORTS_FEED, KR_INTRO_FEED, parseYoutubeFeed } from "../../lib/youtubeFeed.ts";
import { errorText } from "./report.mjs";

const UMA_FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=UCAWxPGGuIfWME2KTLUmSCHw";

async function fetchText(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.text();
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
}
const fetchJson = async (url) => JSON.parse(await fetchText(url));

/** uma.guide 플래너 표: [표 이름, 최소 건수] */
const PLANNER_TABLES = [["Spark Laboratory", 16], ["Trainer Aptitude Tests", 10], ["Masters Challenges", 8], ["Login Bonuses", 225], ["Missions", 1650], ["Anniversary Gifts", 3]];

/** gametora 자료: [이름, 최소 건수, 꼭 있어야 하는 칸] */
const GAMETORA_FILES = [
  ["character-cards", 220, ["card_id", "char_id", "name_ko", "name_jp"]],
  ["support-cards", 460, ["support_id", "char_id", "name_ko", "effects", "rarity"]],
  ["characters", 140, ["char_id", "name_ko"]],
  ["items", 170, ["id"]],
  ["skills", 1580, ["id"]],
  ["races", 265, ["id"]],
  ["scenarios", 12, ["id", "name_ja"]],
  ["gacha/char-standard", 167, ["id"]],
  ["gacha/support-standard", 132, ["id"]],
  ["ko/gacha/special", 183, ["id", "start", "end"]],
  ["events/champions-meeting", 40, ["id", "start"]],
  ["events/league-of-heroes", 13, ["id", "start"]],
  ["events/legend-race", 48, ["races", "start"]],
  ["events/story-events", 46, ["id"]],
];

export async function run(report) {
  const check = async (name, fn) => {
    try {
      report.ok("자료", name, await fn());
    } catch (e) {
      report.fail("자료", name, errorText(e));
    }
  };
  const atLeast = (n, min, what = "건수") => {
    if (!(n >= min)) throw new Error(`${what} ${n}, 최소 ${min}이어야 함`);
    return `${n}건`;
  };
  const day = Math.floor((Date.now() / 1000 + 9 * 3600) / 86_400);
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

  // uma.guide
  let planner;
  await check("uma.guide 플래너 모듈", async () => {
    const html = await fetchText("https://uma.guide/pull-planner/");
    const path = html.match(/<script[^>]*src="([^" ]*\/app\.[^" ]+\.js)"/)?.[1];
    if (!path) throw new Error("앱 모듈 주소를 찾지 못함");
    const appUrl = new URL(path, "https://uma.guide");
    const app = await fetchText(appUrl.href);
    const data = app.match(/from"(\.\/chunks\/uma-data\.[^"]+\.js)"/)?.[1];
    if (!data) throw new Error("자료 모듈 주소를 찾지 못함");
    planner = { app, source: await fetchText(new URL(data, appUrl).href) };
    return path;
  });
  if (planner) {
    const { app, source } = planner;
    for (const [label, min] of PLANNER_TABLES)
      await check(`uma.guide ${label}`, () => {
        const rows = plannerTable(app, source, label);
        if (!Array.isArray(rows)) throw new Error("표를 찾지 못함(변수 이름·형식 변경?)");
        return atLeast(rows.length, min);
      });
    await check("uma.guide 이벤트 회차", () => {
      const rows = plannerEditions(app, source);
      for (const r of rows) if (r.end < r.start || r.start < 1_600_000_000 || r.end > 2_000_000_000) throw new Error(`날짜 이상: ${JSON.stringify(r)}`);
      return [["research", 16], ["exam", 10], ["masters", 8]].map(([k, min]) => `${k} ${atLeast(rows.filter((r) => r.kind === k).length, min, k)}`).join(", ");
    });
    await check("uma.guide 보상", () => {
      const rows = plannerRewardIncomes(app, source);
      const bad = rows.find((r) => ![r.startKr, r.endKr, r.free, r.trainTickets, r.supportTickets].every(Number.isFinite) || r.free < 0 || r.free > 50_000);
      if (bad) throw new Error(`값 이상: ${JSON.stringify(bad)}`);
      return atLeast(rows.length, 680);
    });
    await check("uma.guide 무료 뽑기", () => atLeast(Object.keys(plannerFreePulls(source)).length, 57));
  }

  // gametora
  let manifest;
  await check("gametora 목록", async () => {
    manifest = await fetchJson("https://gametora.com/data/manifests/umamusume.json");
    return atLeast(Object.keys(manifest).length, 50);
  });
  if (manifest)
    for (const [key, min, fields] of GAMETORA_FILES)
      await check(`gametora ${key}`, async () => {
        if (!manifest[key]) throw new Error("목록에 없음");
        const rows = await fetchJson(`https://gametora.com/data/umamusume/${key}.${manifest[key]}.json`);
        if (!Array.isArray(rows)) throw new Error("배열이 아님");
        for (const f of fields) {
          const has = rows.filter((r) => r[f] !== undefined && r[f] !== null && r[f] !== "").length;
          if (has < rows.length * 0.8) throw new Error(`${f} 칸이 ${has}/${rows.length}건에만 있음`);
        }
        return atLeast(rows.length, min);
      });

  // umapyoi
  await check("umapyoi 가챠", async () => {
    const rows = await fetchJson("https://umapyoi.net/api/v1/gacha");
    if (!rows.every((r) => Number.isInteger(r.id) && Number.isFinite(r.start_date))) throw new Error("id·start_date 형식 변경");
    return atLeast(rows.length, 580);
  });
  await check("umapyoi 공지", async () => {
    const pages = await Promise.all([0, 32].map((n) => fetchJson(`https://umapyoi.net/api/v1/news/latest/32/${n}`)));
    const news = pages.flat();
    atLeast(news.length, 64);
    const gachas = parseGachaNotices(news);
    if (gachas.length === 0) throw new Error("최근 공지 64건에서 픽업 가챠를 하나도 읽지 못함");
    const age = Math.floor((Date.now() / 1000 - Math.max(...news.map((n) => n.post_at))) / 86_400);
    if (!Number.isFinite(age)) throw new Error("post_at 형식 변경");
    // 일본서버가 오래 쉬면 새 공지가 없는 것이 정상이다(2026년 12월 긴급 점검은 2주 넘게 이어졌다).
    // 코드로 고칠 일이 아니므로 한 달이 넘을 때만 알린다
    if (age > 30) report.fail("자료", "umapyoi 새 공지", `${age}일 동안 없음 (일본서버 휴지 또는 미러 중단)`, "ops");
    return `${news.length}건, 픽업 가챠 ${gachas.length}건, 마지막 공지 ${age}일 전`;
  });

  // 다음 카페
  for (const [key, { fldid, label }] of Object.entries(BOARDS))
    await check(`다음 카페 ${label}`, async () => {
      const posts = boardPosts(parseBoard(await fetchText(`https://m.cafe.daum.net/${CAFE}/${fldid}`), today), fldid);
      atLeast(posts.length, 10);
      if (!posts.some((p) => p.date)) throw new Error("날짜를 하나도 읽지 못함");
      if (key === "notice") {
        const p = posts.filter((x) => isSchedulePost(x.title)).sort((a, b) => b.dataid - a.dataid)[0];
        if (p) {
          const n = parseSchedule(articleText(await fetchText(postUrl(fldid, p.dataid))), p.date ? Math.floor(Date.parse(p.date) / 86_400_000) : day).length;
          if (n === 0) throw new Error(`스케줄 공지 ${p.dataid}에서 뽑기 일정을 찾지 못함`);
          return `${posts.length}건, 스케줄 공지 뽑기 ${n}건`;
        }
      }
      return `${posts.length}건`;
    });

  // 보상 시트
  await check("보상 시트 패키지 탭", async () => {
    const csv = await fetchText(`${SHEET}/gviz/tq?tqx=out:csv&gid=${PACKAGE_GID}`);
    return `흑우팩 ${atLeast(jewelPacksFromCsv(csv).length, 18, "흑우팩")}, 선택권 ${atLeast(paidSelectFromCsv(csv, BASE_SELECT_SCOPE, null).length, 16, "선택권")}`;
  });

  // 유튜브
  for (const [name, url] of [["공식 채널", UMA_FEED], ["한국 학생 소개", KR_INTRO_FEED], ["승리 포즈 쇼츠", DHEE_SHORTS_FEED]])
    await check(`유튜브 ${name}`, async () => atLeast(parseYoutubeFeed(await fetchText(url)).length, 5));
}
