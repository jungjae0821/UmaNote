import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLivePage } from "../lib/youtubeLive.ts";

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
