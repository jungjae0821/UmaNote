import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGachaItems, cardTables, gachaGroups, parseSelectNotices, ymd, type Notice, type UmapyoiGacha } from "../lib/shopBuild.ts";

const ts = (y: number, m: number, d: number, h = 12) => Date.UTC(y, m - 1, d, h - 9) / 1000;

test("새 주년 선택권은 최신 공지에서 기준일·판매 기간·제외 ★3을 읽는다", () => {
  const campaign: Notice = {
    id: 9001,
    postAt: ts(2027, 2, 24),
    title: "「6th Anniversaryキャンペーン第2弾」開催！",
    text: [
      "販売期間 2/24 12:00 ~ 3/31 4:59",
      "注意事項 1. 「6th Anniversary ★3引換券」で引き換えができる育成ウマ娘は、2027/1/31までにプリティーダービーガチャに登場した★3育成ウマ娘が対象です。",
      "2. 「6th Anniversary SSR引換券」で引き換えができるサポートカードは、2027/1/31までにサポートカードガチャに登場したSSRサポートカードが対象です。",
    ].join("\n"),
  };
  const store: Notice = {
    id: 9000,
    postAt: ts(2027, 2, 24),
    title: "「Cygames WebStore」にて6th Anniversary商品の販売開始！",
    text: "交換対象外★3育成ウマ娘について 下記の★3育成ウマ娘は、「6th Anniversary ★3引換券」の交換対象外です。\n・[王者の喊声]ジャングルポケット\n・[総攬]オルフェーヴル\n\n期間限定商品の販売期間 2/24 12:00 ~ 3/31 4:59",
  };
  const defs = parseSelectNotices([campaign, store]);
  assert.deepEqual(defs["6주년|train"], { to: "2027/1/31", notice: 9001, sale: ["2027/2/24", "2027/3/31"], exclude: ["[王者の喊声]ジャングルポケット", "[総攬]オルフェーヴル"] });
  assert.equal(defs["6주년|support"].to, "2027/1/31");
  assert.equal(defs["6주년|support"].exclude, undefined);
  // 이미 아는 회차는 다시 만들지 않는다
  assert.equal(parseSelectNotices([{ ...campaign, text: campaign.text.replaceAll("6th", "5th") }])["5주년|train"], undefined);
});

test("새 확정 가챠 공지로 가격·제한·범위(한국 기준 날짜)를 만든다", () => {
  const list: UmapyoiGacha[] = [
    { id: 50300, type: 5, card_type: "Outfit", start_date: ts(2027, 1, 1), end_date: ts(2027, 1, 31, 11), image_url: "https://x/announce/9100/Header/gacha_banner_50300.png" },
    { id: 50301, type: 5, card_type: "Support Card", start_date: ts(2027, 1, 1), end_date: ts(2027, 1, 31, 11), image_url: null },
    { id: 30500, type: 3, card_type: "Outfit", start_date: ts(2027, 1, 1), end_date: ts(2027, 1, 10), image_url: "https://x/announce/9101/Header/a.png" },
  ];
  const groups = gachaGroups(list);
  assert.deepEqual(groups.map((g) => g.announce), [9100]);
  const notice: Notice = {
    id: 9100,
    title: "「★3確定」「SSR確定」未年ガチャ開催！",
    text: "お一人様1回限定で引ける…有償ジュエル1500個を使用して、利用できるガチャです。\n★3育成ウマ娘は2025/1/1から2026/12/31までに開催されたガチャでリリースされた育成ウマ娘のみが出現します。\nSSRサポートカードは2025/1/1から2026/12/31までに開催されたガチャでリリースされたスピードタイプのサポートカードのみが出現します。",
  };
  const { confirmed, stepUps } = buildGachaItems(groups, new Map([[9100, notice]]), new Map(), cardTables([], []));
  assert.equal(stepUps.length, 0);
  const [train, support] = confirmed;
  assert.equal(train.name, "★3 확정 양의 해 가챠");
  assert.equal(train.how, "유료 쥬얼 1,500개 10연 · 1인 1회");
  assert.equal(train.scope, "2026/4/22~2028/4/20 출시");
  assert.deepEqual(train.rules, [{ label: null, from: ymd("2025/1/1"), to: ymd("2026/12/31"), types: null }]);
  assert.equal(train.startKr, ymd("2027/1/1") + 476);
  assert.equal(train.krConfirmed, false);
  assert.equal(support.scope, "2026/4/22~2028/4/20 출시 · 스피드 타입");
  assert.deepEqual(support.rules?.[0].types, ["speed"]);
});

test("12월 공지에 적힌 1월 선택권 판매는 다음 해로 읽는다", () => {
  const n: Notice = {
    id: 9100,
    postAt: Date.UTC(2026, 11, 28, 3) / 1000,
    title: "",
    text: "販売期間 1/2 12:00 ~ 1/31 4:59\n「6th Anniversary ★3引換券」で引き換えができる育成ウマ娘は、2026/12/31までに登場した★3育成ウマ娘が対象です。",
  };
  assert.deepEqual(parseSelectNotices([n])["6주년|train"].sale, ["2027/1/2", "2027/1/31"]);
});
