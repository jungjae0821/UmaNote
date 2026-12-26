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
