import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeJpBanners, missingRegularPickups, parseGachaNotices, parsePendingSlug, pendingSlug, pickupKey, type JpRawBanner, type UmapyoiGacha } from "../lib/jpGacha.ts";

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

// 공식 공지 원문을 줄인 것 (umapyoi /api/v1/news 3567·3568)
const POSTED = Date.UTC(2026, 10, 30, 3) / 1000;
const img = (id: number) => `<figure><img src="https://prd-info-umamusume.akamaized.net/announce/1/Header/gacha_banner_${id}.png?c=1"></figure>`;
const pickupNotice = {
  announce_id: 3567,
  title: "育成ウマ娘&サポートカード新登場！ピックアップガチャ開催！",
  post_at: POSTED,
  message:
    `ピックアップ対象は以下のとおりです。<br><h2 class="heading">ピックアップガチャ開催期間</h2>11/30 12:00 ～ 12/11 11:59<br>` +
    `<h2 class="heading">育成ウマ娘</h2>${img(30486)}■新登場の育成ウマ娘（ピックアップ対象）<br>★★★ [Décoration sacrée]デュランダル<br>★★★ [シンデレラグレイ]オグリキャップ<br><br>■ピックアップ対象の育成ウマ娘1<br>★★★ [Décoration sacrée]デュランダル<br>＜おまけ内容＞<br>[Décoration sacrée]デュランダルのピース×90` +
    `<h2 class="heading">サポートカード</h2>${img(30487)}■新登場のサポートカード（ピックアップ対象）<br>・SSR [silent_night.log]エアシャカール<br>・R [トレセン学園]ビリーヴ<h2 class="heading">注意事項</h2>1. 注意<h2 class="heading">ウマ娘ストーリー解放期間</h2>11/30 12:00 ～ 12/11 11:59`,
};
const paidNotice = {
  announce_id: 3568,
  title: "【予告】トゥインクルコレクション プリティーダービーガチャとSSR確定パワーガチャ開催決定！",
  post_at: POSTED,
  message: `<h2 class="heading">開催期間</h2>12/1 12:00 ～ 1/4 11:59<h2 class="heading">育成ウマ娘</h2>${img(30488)}★★★ [蒼炎の誉]グラスワンダー`,
};

test("공식 가챠 공지에서 배너 ID·기간·레인·픽업을 읽고 유료 가챠는 뺀다", () => {
  const list = parseGachaNotices([pickupNotice, paidNotice]);
  assert.deepEqual(list.map((g) => [g.id, g.lane, g.select]), [[30486, "train", false], [30487, "support", false]]);
  const [train, support] = list;
  assert.equal(train.start, Date.UTC(2026, 10, 30, 3) / 1000);
  assert.equal(train.end, Date.UTC(2026, 11, 11, 2, 59, 59) / 1000);
  assert.deepEqual(train.pickups, [
    { rarity: 3, title: "Décoration sacrée", name: "デュランダル", isNew: true },
    { rarity: 3, title: "シンデレラグレイ", name: "オグリキャップ", isNew: true },
  ]);
  assert.deepEqual(support.pickups.map((p) => [p.rarity, p.name]), [[3, "エアシャカール"], [1, "ビリーヴ"]]);
  assert.match(train.art, /gacha_banner_30486\.png/);
});

test("연말에 올라온 공지의 1월 기간은 다음 해로 본다", () => {
  const [g] = parseGachaNotices([{ ...pickupNotice, post_at: Date.UTC(2026, 11, 28, 3) / 1000, message: pickupNotice.message.replace("11/30 12:00 ～ 12/11 11:59", "1/4 12:00 ～ 1/15 11:59") }]);
  assert.equal(g.start, Date.UTC(2027, 0, 4, 3) / 1000);
});

test("다른 출처에 없는 배너는 공식 공지로 채우고, 카드 자료가 없는 픽업은 이름만 남긴다", () => {
  const official = parseGachaNotices([pickupNotice]);
  const cardIds = new Map([[`train:${pickupKey("[シンデレラグレイ]", "オグリキャップ")}`, 100603]]);
  const list = mergeJpBanners({ gametora: { train: [], support: [] }, umapyoi: [], official, cardIds });
  const train = list.find((b) => b.id === 30486)!;
  assert.deepEqual(train.sources, ["official"]);
  assert.deepEqual(train.pickups, [[100603, 0, true]]);
  assert.deepEqual(train.unmatchedPickups.map((p) => p.name), ["デュランダル"]);
  assert.match(train.officialArt ?? "", /30486/);
});

test("이미 있는 배너는 날짜·픽업을 그대로 두고 출처만 더한다", () => {
  const official = parseGachaNotices([pickupNotice]);
  const [b] = mergeJpBanners({ gametora: { train: [raw(30486, 1000)], support: [] }, umapyoi: [], official }).filter((x) => x.id === 30486);
  assert.equal(b.start, 1000);
  assert.deepEqual(b.pickups, [[100101, 7500, true]]);
  assert.deepEqual(b.sources, ["gametora", "official"]);
  assert.deepEqual(b.unmatchedPickups, []);
});

test("umapyoi가 gametora 카드 목록보다 먼저 올라와도 카드 자료가 없는 픽업은 이름을 남기고, 카드가 생기면 이름을 뺀다", () => {
  const official = parseGachaNotices([pickupNotice]);
  const umapyoi = [up(30486, 3, "Outfit", 5000)];
  const umapyoiCards = { 30486: [112102, 100603] };
  const oguri = `train:${pickupKey("[シンデレラグレイ]", "オグリキャップ")}`;
  const before = mergeJpBanners({ gametora: { train: [], support: [] }, umapyoi, umapyoiCards, official, cardIds: new Map([[oguri, 100603]]) }).find((b) => b.id === 30486)!;
  assert.equal(before.start, 5000);
  assert.deepEqual(before.pickups, [[112102, 0, false], [100603, 0, false]]);
  assert.deepEqual(before.unmatchedPickups.map((p) => p.name), ["デュランダル"]);
  const durandal = `train:${pickupKey("[Décoration sacrée]", "デュランダル")}`;
  const after = mergeJpBanners({ gametora: { train: [], support: [] }, umapyoi, umapyoiCards, official, cardIds: new Map([[oguri, 100603], [durandal, 112102]]) }).find((b) => b.id === 30486)!;
  assert.deepEqual(after.unmatchedPickups, []);
});

test("공지 픽업에 순번·캐릭터를 붙이고, umapyoi 상세 이름으로 카드 ID를 먼저 알아낸다", () => {
  const official = parseGachaNotices([pickupNotice]);
  const list = mergeJpBanners({
    gametora: { train: [], support: [] },
    umapyoi: [up(30486, 3, "Outfit", 5000)],
    umapyoiCards: { 30486: [112102] },
    umapyoiDetails: { 30486: [{ id: 112102, title: "[Décoration sacrée]", nameJp: "デュランダル" }] },
    official,
    cardIds: new Map([[`train:${pickupKey("[シンデレラグレイ]", "オグリキャップ")}`, 100603]]),
    charIds: new Map([["デュランダル", 1121]]),
  });
  const b = list.find((x) => x.id === 30486)!;
  assert.deepEqual(b.officialPickups.map((p) => [p.slot, p.id, p.charId]), [[0, 112102, 1121], [1, 100603, undefined]]);
  // 카드 ID는 알지만 gametora 카드 자료가 없으니 이름은 남긴다
  assert.deepEqual(b.unmatchedPickups.map((p) => [p.name, p.id]), [["デュランダル", 112102]]);
});

test("임시 주소는 배너 ID와 공지 안 순번으로 만들고 되읽는다", () => {
  assert.equal(pendingSlug(30486, 1), "p30486-1");
  assert.deepEqual(parsePendingSlug("p30486-1"), { bannerId: 30486, slot: 1 });
  assert.equal(parsePendingSlug("t112102"), null);
});
