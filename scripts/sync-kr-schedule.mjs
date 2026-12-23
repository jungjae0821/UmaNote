// 한국 공식 카페의 월간 스케줄 공지(매달 마지막 주 목요일쯤)를 읽어 lib/data/krSchedule.json에 쌓고,
// 미래시 픽업 일정과 맞는지 대조한 결과를 로그에 남긴다. 화면은 lib/krSchedule.server.ts가 이 파일을 읽어 공지 날짜로 고친다.
// 실행: node scripts/sync-kr-schedule.mjs
import fs from "node:fs/promises";
import { boardPosts, BOARDS, CAFE, parseBoard } from "../lib/cafeNotices.ts";
import { formatMdTime, todayKr, todayKrIso } from "../lib/dates.ts";
import { fixKo, stripBrackets } from "../lib/koName.ts";
import { livePosts, matchSchedule, mergeNotices, readNotice } from "../lib/krSchedule.ts";

const FILE = new URL("../lib/data/krSchedule.json", import.meta.url);
const GAMETORA = "https://gametora.com/data";
const { fldid } = BOARDS.notice;

const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};
const html = async (url) => (await get(url)).text();

const data = JSON.parse(await fs.readFile(FILE, "utf8"));
const board = boardPosts(parseBoard(await html(`https://m.cafe.daum.net/${CAFE}/${fldid}`), todayKrIso()), fldid);
if (board.length === 0) throw new Error("공지 목록을 찾지 못함(페이지 구조 변경?)");

const fresh = [];
const failed = [];
for (const post of livePosts(board, data.notices)) {
  try {
    fresh.push(readNotice(post, await html(post.url), todayKr()));
  } catch (e) {
    console.warn(`스케줄 공지 ${post.dataid} 읽기 실패: ${e.message}`);
    // 게시판에서 내려간 예전 글은 저장해 둔 값으로 충분하다
    if (board.some((p) => p.dataid === post.dataid)) failed.push(post.dataid);
  }
}
const before = JSON.stringify(data.notices);
data.notices = mergeNotices(fresh, data.notices);
if (JSON.stringify(data.notices) === before) console.log("새로 올라오거나 고쳐진 스케줄 공지 없음");
else {
  await fs.writeFile(FILE, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`스케줄 공지 저장: ${fresh.map((n) => `${n.title} (뽑기 ${n.gachas.length})`).join(", ")}`);
}

// 대조 결과는 알림용이라 gametora를 못 읽어도 공지 저장은 살린다
try {
  const manifest = await (await get(`${GAMETORA}/manifests/umamusume.json`)).json();
  const [train, support, chars, supports] = await Promise.all(
    ["ko/gacha/char-standard", "ko/gacha/support-standard", "character-cards", "support-cards"].map(async (k) => (await get(`${GAMETORA}/umamusume/${k}.${manifest[k]}.json`)).json()),
  );
  const card = (c) => ({ title: stripBrackets(fixKo(c.title_ko)), name: fixKo(c.name_ko) ?? "", rarity: c.rarity });
  const cards = new Map([...chars.map((c) => [`train:${c.card_id}`, card(c)]), ...supports.map((c) => [`support:${c.support_id}`, card(c)])]);
  const banners = [["train", train], ["support", support]].flatMap(([lane, rows]) =>
    rows.map((b) => ({ id: b.id, lane, startTs: b.start, endTs: b.end, paidOnly: false, pickups: b.pickups ?? [] })),
  );
  const period = (a, b) => `${formatMdTime(a)} ~ ${formatMdTime(b)}`;
  for (const n of fresh) {
    const { matches, missing } = matchSchedule(n.gachas, banners, (lane, id) => cards.get(`${lane}:${id}`));
    const moved = matches.filter((m) => !m.same);
    console.log(`${n.title}: 일치 ${matches.length - moved.length}, 고침 ${moved.length}, 배너 못 찾음 ${missing.length}`);
    for (const m of moved) console.log(`  고침 ${m.id}: ${period(m.prevStartTs, m.prevEndTs)} → ${period(m.startTs, m.endTs)}`);
    for (const m of missing.filter((x) => x.endTs > Date.now() / 1000)) console.warn(`  배너 못 찾음 ${period(m.startTs, m.endTs)}: ${m.pickups.map((p) => `[${p.title}] ${p.name}`).join(", ")}`);
  }
} catch (e) {
  console.warn(`미래시 대조 못 함: ${e.message}`);
}
if (failed.length) process.exitCode = 1;
