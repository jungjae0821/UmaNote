import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeJpBanners, missingRegularPickups, type JpRawBanner, type UmapyoiGacha } from "../lib/jpGacha.ts";

const raw = (id: number, start: number, pickups: [number, number, boolean][] = [[100101, 7500, true]]): JpRawBanner => ({
  id, start, end: start + 10 * 86_400, lineup: { "7500": pickups.map((p) => p[0]) }, pickups,
});
const up = (id: number, type: number, card: "Outfit" | "Support Card", start: number): UmapyoiGacha => ({
  id, type, card_type: card, start_date: start, end_date: start + 10 * 86_400, image_url: `https://img/${id}.png`,
});

test("두 출처의 같은 배너는 하나로 합치고 날짜는 umapyoi, 픽업은 gametora를 쓴다", () => {
  const [b] = mergeJpBanners({ gametora: { train: [raw(30484, 1000)], support: [] }, umapyoi: [up(30484, 3, "Outfit", 1000 + 3600)] });
  assert.equal(b.start, 1000 + 3600);
  assert.deepEqual(b.sources, ["gametora", "umapyoi"]);
  assert.deepEqual(b.pickups, [[100101, 7500, true]]);
  assert.equal(b.officialArt, "https://img/30484.png");
  assert.equal(b.dateConflict, false);
});

test("시작 시각이 3시간 넘게 다르면 umapyoi 날짜를 쓰고 어긋남을 표시한다", () => {
  const [b] = mergeJpBanners({ gametora: { train: [raw(30002, 0)], support: [] }, umapyoi: [up(30002, 3, "Outfit", 86_400)] });
  assert.equal(b.start, 86_400);
  assert.equal(b.dateConflict, true);
});

test("gametora에 없는 셀렉트 픽업은 umapyoi에서 가져오고 픽업은 비운다", () => {
  const list = mergeJpBanners({
    gametora: { train: [], support: [] },
    umapyoi: [up(30485, 12, "Support Card", 5000), up(30230, 11, "Outfit", 4000)],
  });
  assert.deepEqual(list.map((b) => [b.id, b.lane, b.select, b.pickups?.length]), [[30230, "train", true, 0], [30485, "support", true, 0]]);
});

test("상설·유료·확정 가챠와 날짜 없는 자리표시는 넣지 않는다", () => {
  const list = mergeJpBanners({
    gametora: { train: [raw(39999, 2_200_000_000)], support: [] },
    umapyoi: [up(10001, 1, "Outfit", 0), up(50254, 15, "Support Card", 0), up(20032, 13, "Support Card", 0), { ...up(30500, 3, "Outfit", 0), start_date: 2_200_000_000 }],
  });
  assert.deepEqual(list, []);
});

test("gametora가 실패해도 umapyoi로 일반 픽업을 채우고, 상세에서 읽은 픽업 카드를 쓴다", () => {
  const umapyoi = [up(30490, 3, "Outfit", 9000)];
  assert.deepEqual(missingRegularPickups(new Set(), umapyoi), [30490]);
  const [b] = mergeJpBanners({ gametora: { train: [], support: [] }, umapyoi, umapyoiCards: { 30490: [107501] } });
  assert.equal(b.select, false);
  assert.deepEqual(b.pickups, [[107501, 0, false]]);
  assert.deepEqual(b.lineup, {});
});

test("umapyoi가 실패하면 gametora만으로 채운다", () => {
  const list = mergeJpBanners({ gametora: { train: [raw(30484, 1000)], support: [raw(30483, 1000)] }, umapyoi: [] });
  assert.deepEqual(list.map((b) => [b.id, b.lane, b.sources]), [[30483, "support", ["gametora"]], [30484, "train", ["gametora"]]]);
});
