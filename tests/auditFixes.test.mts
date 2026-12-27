import assert from "node:assert/strict";
import { test } from "node:test";
import { yearNear, yearNearTs } from "../lib/dates.ts";
import { plannerFreePulls } from "../lib/freePulls.ts";
import { draw, toTable } from "../lib/gachaDraw.ts";
import { parsePeriod } from "../lib/krSchedule.ts";
import { articleText } from "../lib/maintenancePush.ts";
import { searchItems } from "../lib/search.ts";
import { parseYoutubeFeed } from "../lib/youtubeFeed.ts";
import { parseLivePage } from "../lib/youtubeLive.ts";

test("연도 없는 날짜: 12월 글의 1월은 다음 해, 1월 글의 12월은 지난해", () => {
  assert.equal(yearNear(2026, 12, 1), 2027);
  assert.equal(yearNear(2027, 1, 12), 2026);
  assert.equal(yearNear(2026, 6, 7), 2026);
  // 일본 시각 2027-01-01 03:00에 쓴 글(UTC로는 2026-12-31)은 2027년으로 본다
  assert.equal(yearNearTs(Date.parse("2027-01-01T03:00:00+09:00") / 1000, 1), 2027);
});

test("기간 끝이 정각이면 59초를 더하지 않는다", () => {
  const ref = Math.floor(Date.UTC(2026, 11, 1) / 86_400_000);
  const kr = (m: number, d: number, h: number, min: number, s = 0) => Date.UTC(2026, m - 1, d, h - 9, min, s) / 1000;
  assert.equal(parsePeriod("- 12월 3일(목) 12:00 ~ 12월 13일(일) 11:59", ref)!.endTs, kr(12, 13, 11, 59, 59));
  assert.equal(parsePeriod("- 12월 3일(목) 12:00 ~ 12월 13일(일) 12:00", ref)!.endTs, kr(12, 13, 12, 0));
});

test("같은 배너에 똑같이 적힌 무료 뽑기 캠페인은 한 번만 센다", () => {
  const c = { freePullType: 10, freePullStartDate: 1_700_000_000, freePullEndDate: 1_700_000_000 + 2 * 86_400 };
  const one = `{"id":30001,"jpStartDate":1,"jpEndDate":2,"freePulls":${JSON.stringify([c])}}`;
  const twice = `{"id":30001,"jpStartDate":1,"jpEndDate":2,"freePulls":${JSON.stringify([c, c])}}`;
  assert.deepEqual(plannerFreePulls(twice), plannerFreePulls(one));
});

test("확률 0인 카드는 뽑히지 않고, 빈 확률표는 오류를 낸다", () => {
  const card = (id: number, weight: number) => ({ id, weight, rarity: 3 }) as never;
  const t = toTable([card(1, 0), card(2, 5), card(3, 0)], (c: { weight: number }) => c.weight);
  for (const r of [0, 0.5, 0.999999, 1]) assert.equal((draw(t, r) as { id: number }).id, 2);
  assert.throws(() => draw(toTable([], () => 0), 0.5));
});

test("점검 공지 본문에서 댓글 영역은 버린다", () => {
  const html = '<div id="article">12월 3일(목) 10:00 ~ 12:00 점검</div><div id="commentListBtn">12월 9일 10:00 언제 끝나요</div>';
  const text = articleText(html);
  assert.match(text, /12월 3일/);
  assert.doesNotMatch(text, /12월 9일/);
});

test("라이브 판정은 이 영상의 재생 정보만 본다", () => {
  const CH = "UC_test";
  const page = (embed: boolean, extra = "") =>
    `<script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"OK","playableInEmbed":${embed}},"videoDetails":{"videoId":"abcdefghijk","isLive":true,"channelId":"${CH}","title":"t"}};</script>${extra}`;
  assert.notEqual(parseLivePage(page(true, '{"related":{"playableInEmbed":false}}'), CH), null);
  assert.equal(parseLivePage(page(false), CH), null);
});

test("검색은 전각 글자도 보통 글자로 맞춘다", () => {
  const items = [{ group: "서포트 카드" as const, title: "SSR 키타산 블랙", sub: "", href: "/x" }];
  assert.equal(searchItems(items, "ＳＳＲ").length, 1);
});

test("RSS의 16진 문자 참조와 범위를 벗어난 참조", () => {
  const xml = `<entry><yt:videoId>abcdefghijk</yt:videoId><title>A&#x26;B &#9999999;</title><published>2026-01-01T00:00:00Z</published><media:thumbnail url="https://i.ytimg.com/a.jpg?x=1&amp;y=2"/></entry>`;
  const [v] = parseYoutubeFeed(xml);
  assert.equal(v.title, "A&B &#9999999;");
  assert.equal(v.thumbnail, "https://i.ytimg.com/a.jpg?x=1&y=2");
});
