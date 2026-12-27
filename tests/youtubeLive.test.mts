import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeLive, parseLivePage } from "../lib/youtubeLive.ts";

const CH = "UCAWxPGGuIfWME2KTLUmSCHw";
const page = (details: object, extra = "") =>
  `<script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"OK","playableInEmbed":true},"videoDetails":${JSON.stringify(details)},"x":1};</script>${extra}`;
const live = { videoId: "HMX1wzOPUlI", title: "「ウマ娘」ぱかライブTV' #10 {생방송}", lengthSeconds: "0", isLive: true, channelId: CH, shortDescription: 'a "}" b', isLiveContent: true };

test("방송 중인 영상의 ID·제목", () => {
  assert.deepEqual(parseLivePage(page(live), CH), {
    id: "HMX1wzOPUlI",
    title: "「ウマ娘」ぱかライブTV' #10 {생방송}",
  });
});

test("예약만 된 방송은 뺀다", () => {
  assert.equal(parseLivePage(page({ ...live, isLive: undefined, isUpcoming: true }), CH), null);
  assert.equal(parseLivePage(page({ ...live, isUpcoming: true }), CH), null);
});

test("최초 공개(premiere)는 뺀다", () => {
  assert.equal(parseLivePage(page({ ...live, lengthSeconds: "1234" }), CH), null);
  assert.equal(parseLivePage(page({ ...live, isLiveContent: false }), CH), null);
  const premiereDate = (text: string) =>
    page({ videoId: "HMX1wzOPUlI", title: "t", channelId: CH }, `"videoPrimaryInfoRenderer":{"title":{"runs":[{"text":"t"}]},"dateText":{"simpleText":"${text}"}},"videoViewCountRenderer":{"isLive":true}`);
  assert.equal(parseLivePage(premiereDate("최초 공개 시작: 3분 전"), CH), null);
  assert.equal(parseLivePage(premiereDate("Premiere in progress"), CH), null);
  assert.deepEqual(parseLivePage(premiereDate("실시간 스트리밍 시작: 3분 전"), CH), { id: "HMX1wzOPUlI", title: "t" });
});

test("끝난 방송·다른 채널·퍼가기 막힘·채널 홈은 null", () => {
  assert.equal(parseLivePage(page({ ...live, isLive: undefined }), CH), null);
  assert.equal(parseLivePage(page({ ...live, channelId: "UCother" }), CH), null);
  assert.equal(parseLivePage(page(live).replace('"playableInEmbed":true', '"playableInEmbed":false'), CH), null);
  assert.equal(parseLivePage('<link rel="canonical" href="https://www.youtube.com/channel/x">', CH), null);
});

// 클라우드 서버가 받는 "봇이 아닌지 확인" 페이지: 플레이어 정보 없이 화면 정보만 있다
const botPage = (owner = CH, isLive = true) =>
  `<link rel="canonical" href="https://www.youtube.com/watch?v=HMX1wzOPUlI"><script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"LOGIN_REQUIRED","reason":"Sign in"}};` +
  `var ytInitialData = {"contents":{"videoPrimaryInfoRenderer":{"title":{"runs":[{"text":"ぱかライブTV' "},{"text":"#10"}]},"viewCount":{"videoViewCountRenderer":{"viewCount":{"runs":[{"text":"68,004"}]},"isLive":${isLive}}}},` +
  `"videoOwnerRenderer":{"title":{"runs":[{"text":"ぱかチューブっ!","navigationEndpoint":{"browseEndpoint":{"browseId":"${owner}"}}}]}}}};</script>`;

test("플레이어 정보가 빠진 페이지는 화면 정보로 판정한다", () => {
  assert.deepEqual(parseLivePage(botPage(), CH), { id: "HMX1wzOPUlI", title: "ぱかライブTV' #10" });
  assert.equal(parseLivePage(botPage("UCother"), CH), null);
  assert.equal(parseLivePage(botPage(CH, false), CH), null);
});

test("LOGIN_REQUIRED 페이지: 플레이어 정보에 방송 중 표시가 없어도 조회수 칸으로 판정한다", () => {
  const html = page({ videoId: "HMX1wzOPUlI", title: "ぱかライブTV' #10", channelId: CH }, '"videoViewCountRenderer":{"isLive":true}');
  assert.deepEqual(parseLivePage(html, CH), { id: "HMX1wzOPUlI", title: "ぱかライブTV' #10" });
  assert.equal(parseLivePage(html, "UCother"), null);
  assert.equal(parseLivePage(page({ videoId: "HMX1wzOPUlI", title: "t", channelId: CH }), CH), null);
});

const S = (channel: "jp" | "kr", id: string) => ({ channel, id, title: `${channel}-${id}` });
const none = new Set<string>();

test("mergeLive: 한 번 빠진 방송은 남기고, 두 번 연속 빠지면 치운다", () => {
  const a = S("jp", "aaaaaaaaaaa");
  const first = mergeLive([a], [], {}, none);
  assert.deepEqual(first.list, [a]);
  assert.deepEqual(first.misses, { [a.id]: 1 });
  assert.deepEqual(mergeLive(first.list, [], first.misses, none).list, []);
  // 사이에 다시 잡히면 처음부터 센다
  const back = mergeLive(first.list, [a], first.misses, none);
  assert.deepEqual(back, { list: [a], misses: {} });
});

test("mergeLive: 순서를 지키고 새 방송은 뒤에 붙인다", () => {
  const a = S("jp", "aaaaaaaaaaa");
  const b = S("kr", "bbbbbbbbbbb");
  assert.deepEqual(mergeLive([a], [b, a], {}, none).list, [a, b]);
});

test("mergeLive: 같은 채널이 방송을 다시 켜면 예전 자리를 바로 새 방송으로 바꾼다", () => {
  const a = S("jp", "aaaaaaaaaaa");
  const b = S("kr", "bbbbbbbbbbb");
  const a2 = S("jp", "ccccccccccc");
  assert.deepEqual(mergeLive([a, b], [b, a2], {}, none).list, [a2, b]);
});

test("mergeLive: 플레이어가 끝났다고 한 방송은 서버 결과에 남아 있어도 붙이지 않는다", () => {
  const a = S("jp", "aaaaaaaaaaa");
  assert.deepEqual(mergeLive([a], [a], {}, new Set([a.id])).list, []);
  assert.deepEqual(mergeLive([], [a], {}, new Set([a.id])).list, []);
});
