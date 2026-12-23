import assert from "node:assert/strict";
import { test } from "node:test";
import { articleText, isSchedulePost, latestFixes, livePosts, matchSchedule, mergeNotices, normName, parsePeriod, parseSchedule, scheduleFixes } from "../lib/krSchedule.ts";

const DAY = 86_400;
const kr = (y: number, m: number, d: number, hh: number, mm: number, ss = 0) => Date.UTC(y, m - 1, d, hh, mm, ss) / 1000 - 9 * 3600;
const dayOf = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 1000 / DAY;
const REF = dayOf(2026, 11, 26); // 공지가 올라온 날

const text = `안녕하세요. 트레이너님.
❖ 12월 3일(목) 개최 예정, 픽업 프리티 더비 뽑기 & 셀렉트 픽업 서포트 카드 뽑기
1. 일정
- 12월 3일(목) 12:00 ~ 12월 13일(일) 11:59
2. 뽑기 대상
- 픽업 육성 우마무스메
· ★★★ [Éclat d'été] 비블로스
- 픽업 서포트 카드 후보(2장 선택 필수)
· SSR [세상을 바꾸는 시선] 아몬드 아이
· SSR [Cocoon] 에어 샤커
❖ 12월 13일(일) 개최 예정, 기념 뽑기
1. 일정
- 12월 13일(일) 점검 완료 후 ~ 2027년 1월 8일(금) 11:59
2. 뽑기 대상
- 픽업 육성 우마무스메
· ★★★ [진홍빛 염원의 서의] 스틸 인 러브
- 픽업 서포트 카드
· SSR [변덕스러운 나그네별] 스테이 골드
· R [트레센 학원] 스테이 골드
❖ 12월 29일(화) 개최 예정, 픽업 프리티 더비 뽑기
1. 일정
- 12월 29일(화) 12:00 ~ 1월 8일(금) 11:59
2. 뽑기 대상
· ★★★ [Red Devil Gear] 에스푸아르 시티
❖ 스토리 이벤트 「말・마음・울려라」
1. 일정
- 12월 18일(금) 12:00 ~ 12월 29일(화) 11:59`;

test("월간 스케줄 공지 제목만 고른다", () => {
  assert.equal(isSchedulePost("(수정) 우마무스메 프리티 더비 12월 스케줄"), true);
  assert.equal(isSchedulePost("12월 3일(목) 업데이트 안내"), false);
});

test("카페 글 HTML에서 본문 글자를 줄 단위로 꺼낸다", () => {
  const html = `<div>머리</div><div id="article" class="x"><p>❖ 12월&nbsp;3일 뽑기</p><script>var a=1;</script><p>· ★★★ [A &amp; B] 이름<br>둘째 줄</p></div><li id="commentListBtn">댓글</li>`;
  assert.equal(articleText(html), "❖ 12월 3일 뽑기\n· ★★★ [A & B] 이름\n둘째 줄");
  assert.equal(articleText("<div>본문 없음</div>"), "");
});

test("기간: 연도 생략·해 넘김·점검 완료 후", () => {
  assert.deepEqual(parsePeriod("- 12월 3일(목) 12:00 ~ 12월 13일(일) 11:59", REF), {
    startTs: kr(2026, 12, 3, 12, 0),
    startLoose: false,
    endTs: kr(2026, 12, 13, 11, 59, 59),
  });
  // 끝에 연도가 없어도 시작보다 앞서면 다음 해
  assert.equal(parsePeriod("- 12월 29일(화) 12:00 ~ 1월 8일(금) 11:59", REF)!.endTs, kr(2027, 1, 8, 11, 59, 59));
  const loose = parsePeriod("- 12월 13일(일) 점검 완료 후 ~ 2027년 1월 8일(금) 11:59", REF)!;
  assert.equal(loose.startLoose, true);
  assert.equal(loose.startTs, kr(2026, 12, 13, 12, 0));
  // 1월 공지를 12월 말에 올려도 다음 해 1월로 본다
  assert.equal(parsePeriod("1월 2일 12:00 ~ 1월 9일 11:59", dayOf(2026, 12, 28))!.startTs, kr(2027, 1, 2, 12, 0));
  assert.equal(parsePeriod("일정 미정", REF), null);
});

test("뽑기 묶음만 읽고, 셀렉트 후보는 픽업에서 뺀다", () => {
  const g = parseSchedule(text, REF);
  assert.equal(g.length, 3);
  assert.deepEqual(g[0].pickups, [{ lane: "train", rarity: 3, title: "Éclat d'été", name: "비블로스" }]);
  assert.deepEqual(
    g[1].pickups.map((p) => [p.lane, p.rarity, p.name]),
    [
      ["train", 3, "스틸 인 러브"],
      ["support", 3, "스테이 골드"],
      ["support", 1, "스테이 골드"],
    ],
  );
  assert.equal(g[2].endTs, kr(2027, 1, 8, 11, 59, 59));
});

test("이름 비교는 공백·가운뎃점 차이를 무시한다", () => {
  assert.equal(normName("말・마음・울려라"), normName("말·마음·울려라"));
  assert.equal(normName("Éclat d'été"), normName("Éclat d’été".replace("’", "'")));
});

const cards: Record<string, { title: string; name: string; rarity: number }> = {
  "train:1": { title: "Éclat d'été", name: "비블로스", rarity: 3 },
  "train:2": { title: "진홍빛 염원의 서의", name: "스틸 인 러브", rarity: 3 },
  "support:3": { title: "변덕스러운 나그네별", name: "스테이 골드", rarity: 3 },
  "support:4": { title: "트레센 학원", name: "스테이 골드", rarity: 1 },
  "train:5": { title: "Red Devil Gear", name: "에스푸아르 시티", rarity: 3 },
};
const lookup = (lane: "train" | "support", id: number) => cards[`${lane}:${id}`];
const banner = (id: number, lane: "train" | "support", startTs: number, endTs: number, ids: number[], paidOnly = false) => ({
  id,
  lane,
  startTs,
  endTs,
  paidOnly,
  pickups: ids.map((c): [number, number, boolean] => [c, 750, false]),
});

test("날짜가 같은 배너는 건드리지 않는다 (점검 완료 후는 날짜만 비교)", () => {
  const banners = [
    banner(10, "train", kr(2026, 12, 3, 12, 0), kr(2026, 12, 13, 11, 59, 59), [1]),
    banner(11, "train", kr(2026, 12, 13, 12, 0), kr(2027, 1, 8, 11, 59, 59), [2]),
    banner(12, "support", kr(2026, 12, 13, 12, 0), kr(2027, 1, 8, 11, 59, 59), [3, 4]),
    banner(13, "train", kr(2026, 12, 29, 12, 0), kr(2027, 1, 8, 11, 59, 59), [5]),
  ];
  assert.deepEqual(scheduleFixes(parseSchedule(text, REF), banners, lookup), []);
});

test("날짜가 다르면 공지 날짜로 고칠 값을 낸다", () => {
  const banners = [
    // 종료가 하루 늦게 잡힌 배너
    banner(10, "train", kr(2026, 12, 3, 12, 0), kr(2026, 12, 14, 11, 59, 59), [1]),
    // 시작이 하루 이르게 잡힌 배너 (공지는 점검 완료 후 → 공지 날 12:00)
    banner(12, "support", kr(2026, 12, 12, 12, 0), kr(2027, 1, 8, 11, 59, 59), [3, 4]),
  ];
  assert.deepEqual(scheduleFixes(parseSchedule(text, REF), banners, lookup), [
    { id: 10, startTs: kr(2026, 12, 3, 12, 0), endTs: kr(2026, 12, 13, 11, 59, 59), prevStartTs: kr(2026, 12, 3, 12, 0), prevEndTs: kr(2026, 12, 14, 11, 59, 59) },
    { id: 12, startTs: kr(2026, 12, 13, 12, 0), endTs: kr(2027, 1, 8, 11, 59, 59), prevStartTs: kr(2026, 12, 12, 12, 0), prevEndTs: kr(2027, 1, 8, 11, 59, 59) },
  ]);
});

test("복각·유료 배너·멀리 떨어진 배너는 잡지 않는다", () => {
  const banners = [
    // 같은 카드지만 1년 전 배너
    banner(20, "train", kr(2025, 12, 3, 12, 0), kr(2025, 12, 14, 11, 59, 59), [1]),
    // 유료 전용
    banner(21, "train", kr(2026, 12, 3, 12, 0), kr(2026, 12, 20, 11, 59, 59), [1], true),
  ];
  assert.deepEqual(scheduleFixes(parseSchedule(text, REF), banners, lookup), []);
});

test("여러 후보 중 공지 시작일에 가장 가까운 배너를 고른다", () => {
  const banners = [
    banner(30, "train", kr(2026, 11, 20, 12, 0), kr(2026, 11, 30, 11, 59, 59), [1]),
    banner(31, "train", kr(2026, 12, 4, 12, 0), kr(2026, 12, 13, 11, 59, 59), [1]),
  ];
  assert.deepEqual(
    scheduleFixes(parseSchedule(text, REF), banners, lookup).map((f) => f.id),
    [31],
  );
});

test("취소선으로 남긴 예전 날짜는 읽지 않는다", () => {
  const html = `<div id="article"><p>❖ 픽업 뽑기</p><p>- 12월 3일(목) 12:00 ~ <s>12월 10일(목) 11:59</s> 12월 17일(목) 11:59</p><p>· ★★★ [A] 이름</p></div>`;
  assert.equal(parseSchedule(articleText(html), REF)[0].endTs, kr(2026, 12, 17, 11, 59, 59));
});

test("최신 공지가 지금 일정과 같으면 예전 공지 날짜로 되돌리지 않는다", () => {
  const banner = { id: 1, lane: "train" as const, startTs: kr(2026, 11, 26, 12, 0), endTs: kr(2026, 12, 10, 11, 59, 59), paidOnly: false, pickups: [[1, 7500, true]] as [number, number, boolean][] };
  const notice = (url: string, endTs: number) => ({
    url,
    gachas: [{ startTs: banner.startTs, startLoose: false, endTs, heading: "", pickups: [{ lane: "train" as const, rarity: 3, title: "A", name: "B" }] }],
  });
  const card = () => ({ title: "A", name: "B", rarity: 3 });
  const old = notice("old", kr(2026, 12, 3, 11, 59, 59));
  assert.deepEqual(latestFixes([notice("new", banner.endTs), old], [banner], card), []);
  // 두 공지가 모두 다르면 최신 공지를 따른다
  const fixed = latestFixes([notice("new", kr(2026, 12, 17, 11, 59, 59)), old], [banner], card);
  assert.deepEqual(fixed.map((f) => [f.url, f.endTs]), [["new", kr(2026, 12, 17, 11, 59, 59)]]);
});

const gacha = (pickups: [string, string][], rarity = 3) => ({
  startTs: kr(2026, 10, 30, 12, 0),
  startLoose: false,
  endTs: kr(2026, 11, 10, 11, 59, 59),
  heading: "",
  pickups: pickups.map(([title, name]) => ({ lane: "train" as const, rarity, title, name })),
});
const names: Record<number, { title: string; name: string; rarity: number }> = {
  1: { title: "A", name: "가", rarity: 3 },
  2: { title: "B", name: "나", rarity: 3 },
  3: { title: "다른 번역", name: "나", rarity: 3 },
  4: { title: "D", name: "라", rarity: 2 },
};
const byId = (_: string, id: number) => names[id];
const at = (id: number, day: number, ids: number[]) => banner(id, "train", kr(2026, 10, day, 12, 0), kr(2026, 11, 9, 11, 59, 59), ids);

test("공지 한 묶음이 배너 둘로 나뉘어 있으면 둘 다 고친다", () => {
  const { matches, missing } = matchSchedule([gacha([["A", "가"], ["B", "나"]])], [at(1, 30, [1]), at(2, 30, [2])], byId);
  assert.deepEqual(matches.map((m) => [m.id, m.same]), [[1, false], [2, false]]);
  assert.equal(missing.length, 0);
});

test("카드 제목 번역이 다르면 가까운 날짜의 이름이 같은 배너가 하나일 때만 맞춘다", () => {
  const g = [gacha([["A", "가"], ["B", "나"]])];
  assert.deepEqual(matchSchedule(g, [at(1, 29, [1, 3])], byId).matches.map((m) => m.id), [1]);
  // 후보가 둘이거나 멀리 떨어져 있으면 짐작하지 않고 못 찾았다고 알린다
  assert.equal(matchSchedule(g, [at(1, 29, [1, 3]), at(2, 28, [1, 3])], byId).missing.length, 1);
  assert.equal(matchSchedule(g, [at(1, 1, [1, 3])], byId).missing.length, 1);
});

test("★3 없이 ★2만 픽업해도 맞춘다", () => {
  assert.deepEqual(matchSchedule([gacha([["D", "라"]], 2)], [at(1, 30, [4])], byId).matches.map((m) => m.id), [1]);
});

test("게시판에서 밀려난 글도 다시 읽고, 못 읽은 글은 저장한 값을 쓴다", () => {
  const post = (dataid: number, title = `${dataid}월 스케줄`) => ({ dataid, title, date: "2026-11-26", url: `u${dataid}` });
  const saved = [{ ...post(11), gachas: [gacha([["A", "가"]])] }, { ...post(10), gachas: [] }];
  assert.deepEqual(livePosts([post(12), post(13, "점검 안내")], saved).map((p) => p.dataid), [12, 11]);
  assert.deepEqual(livePosts([], saved).map((p) => p.dataid), [11, 10]);
  const merged = mergeNotices([{ ...post(12), gachas: [] }, { ...post(10), gachas: [gacha([["B", "나"]])] }], saved);
  assert.deepEqual(merged.map((n) => [n.dataid, n.gachas.length]), [[12, 0], [11, 1], [10, 1]]);
});
