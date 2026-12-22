import assert from "node:assert/strict";
import { test } from "node:test";
import { jewelPackEndsAt, jewelPackRevealFrom, jewelPacksBetween, jewelPackVisible, plan, pullsFor, type JewelPackSale, type PlanInput } from "../lib/jewelPlan.ts";
import { jewelPacksFromCsv, mergeJewelPacks, parseJewelPackPeriods, unionPacks, withPackEnds, type Notice } from "../lib/shopBuild.ts";
import fs from "node:fs";

const dayOfYmd = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
const JEWEL_PACKS: JewelPackSale[] = JSON.parse(fs.readFileSync(new URL("../lib/data/shop.json", import.meta.url), "utf8")).jewelPacks;

// 보상 시트 `패키지(선택권,흑우팩)` 탭과 같은 모양: A~D 선택권, F~J 흑우팩
const CSV_ROWS = [
  `"","","이름","","","","","이름","","출처"`,
  `"25. 08. 24","26. 12. 13","4.5주년 기념 3성 선택권(3만원)","1,500","","25. 08. 24","26. 12. 13","4.5주년 기념 7500 쥬얼","7,500","https://gamewith.jp/uma-musume/article/show/513813"`,
  `"","","","","","25. 08. 24","26. 12. 13","4.5주년 기념 7500 쥬얼","7,500",""`,
  `"","","","","","25. 08. 24","26. 12. 13","4.5주년 기념 1500 쥬얼","1,500",""`,
  `"","","","","","25. 08. 24","26. 12. 13","4.5주년 기념 8250 쥬얼","","Cygames WebStore 한정(한섭 도입여부 불분명)"`,
  `"","","","","","25. 10. 29","27. 02. 17","온천 7500 쥬얼","7,500","https://gamewith.jp/uma-musume/article/show/523065"`,
];
const CSV = CSV_ROWS.join("\n");

test("흑우팩은 같은 날·같은 크기 행 수를 구매 횟수로 묶고 WebStore 한정(쥬얼 수 없음)은 뺀다", () => {
  const packs = jewelPacksFromCsv(CSV);
  assert.deepEqual(
    packs.map((p) => [p.sale, p.jewels, p.count, p.startKr]),
    [
      ["4.5주년 기념", 7500, 2, dayOfYmd(2026, 12, 13)],
      ["4.5주년 기념", 1500, 1, dayOfYmd(2026, 12, 13)],
      ["온천", 7500, 1, dayOfYmd(2027, 2, 17)],
    ],
  );
  // 출처 URL이 없는 행은 같은 판매 묶음의 앞 행 URL을 이어 쓴다
  assert.equal(packs[1].url, "https://gamewith.jp/uma-musume/article/show/513813");
  // 선택권 행(A~D)은 흑우팩으로 읽지 않는다
  assert.ok(packs.every((p) => !p.sale.includes("선택권")));
});

test("스냅샷에 흑우팩 판매가 있다", () => {
  assert.ok(JEWEL_PACKS.length > 0);
  assert.ok(JEWEL_PACKS.every((p) => p.count > 0 && p.jewels > 0 && p.id.startsWith("jewel-pack-")));
});

const sale = (id: string, startKr: number, jewels: number, count: number, endKr = startKr + 30): JewelPackSale => ({ id, sale: id, startJp: startKr - 476, startKr, jewels, count, endKr, url: "" });
const sales = [sale("ended", 60, 7500, 3), sale("ongoing", 90, 7500, 3), sale("big", 110, 7500, 3), sale("small", 110, 1500, 4), sale("onTarget", 130, 7500, 2), sale("late", 131, 7500, 3)];

test("흑우팩은 끝나지 않았고 목표 시작일까지 시작하는 판매만, 구매 가능 횟수까지만 센다", () => {
  const got = jewelPacksBetween(sales, { ended: 3, ongoing: 1, big: 9, small: 2, onTarget: 1, late: 3 }, 100, 130);
  assert.deepEqual(got.map((s) => [s.id, s.bought]), [["ongoing", 1], ["big", 3], ["small", 2], ["onTarget", 1]]);
  assert.deepEqual(jewelPacksBetween(sales, {}, 100, 130), []);
});

test("산 흑우팩 쥬얼은 유료 쥬얼에 더해 유료 전용 가챠에도 쓴다", () => {
  const base: PlanInput = { today: 100, target: 130, paid: 0, free: 0, trainTickets: 0, supportTickets: 0, monthly: false, pass: "none", teamClass: 0, incomes: [] };
  const none = plan({ ...base, jewelPacks: sales });
  const bought = plan({ ...base, jewelPacks: sales, jewelPackBuys: { big: 2, small: 1 } });
  assert.equal(bought.packPaid, 7500 * 2 + 1500);
  assert.equal(bought.paid - none.paid, 16500);
  assert.equal(bought.free, none.free);
  assert.equal(pullsFor(bought, "support", true).total, Math.floor(16500 / 150));
});

test("흑우팩 한국 가격은 그동안 한국서버에서 판 값을 쓴다", async () => {
  const { jewelPackPrice } = await import("../lib/calcOptions.ts");
  assert.equal(jewelPackPrice(7500), 99_000);
  assert.equal(jewelPackPrice(1500), 20_000);
  assert.equal(jewelPackPrice(8250), null);
  // 스냅샷의 판매는 모두 한국 가격을 아는 크기다
  assert.ok(JEWEL_PACKS.every((p) => jewelPackPrice(p.jewels) !== null));
});

// 2025-08-24 12:00 KST 게시
const posted = Date.UTC(2025, 7, 24, 3) / 1000;
const notice = (text: string): Notice => ({ id: 2720, title: "", text, postAt: posted });

test("일본 공지의 판매 기간을 읽어 한국 마지막 판매일을 붙인다 (WebStore 한정은 건너뜀)", () => {
  const periods = parseJewelPackPeriods([
    notice("販売内容 ・4.5th Anniv.記念 3回限定 ジュエル 7500個 ・4.5th Anniv.記念 4回限定 ジュエル 1500個 販売期間 8/24 12:00 ～ 9/30 4:59"),
    notice("・4.5th Anniv.記念 1回限定 ジュエル 8250個（有償ジュエル7500個+無償ジュエル750個） 販売期間 8/24 12:00 ～ 9/30 4:59"),
    { id: 2984, title: "", text: "・ゆく年くる年キャンペーン 3回限定 ジュエル 7500個 販売期間 12/26 12:00 ～ 2/28 4:59", postAt: Date.UTC(2025, 11, 26, 3) / 1000 },
  ]);
  assert.deepEqual(periods.map((p) => [p.jewels, p.startJp, p.endJp]), [
    [7500, dayOfYmd(2025, 8, 24), dayOfYmd(2025, 9, 29)],
    [1500, dayOfYmd(2025, 8, 24), dayOfYmd(2025, 9, 29)],
    [7500, dayOfYmd(2025, 12, 26), dayOfYmd(2026, 2, 27)],
  ]);
  const packs = withPackEnds(jewelPacksFromCsv(CSV), periods);
  // 4.5주년: 한국 12/13 시작 + 일본 판매 36일 → 2027/1/18까지 (1/19 04:59 종료)
  assert.equal(packs[0].endKr, dayOfYmd(2027, 1, 18));
  // 공지에서 못 찾은 판매는 시작일 + 30일
  assert.equal(packs[2].endKr, packs[2].startKr + 29);
  // 끝나는 시각은 마지막 판매일 다음 날 05:00 KST
  assert.equal(jewelPackEndsAt(packs[0]), Date.UTC(2027, 0, 18, 20) / 1000);
});

test("시트에 없는 판매는 일본 공지로 만들고(일본 날짜 + 476일), 시트에 있는 판매는 시트를 따른다", () => {
  const periods = parseJewelPackPeriods([
    notice("販売内容 ・4.5th Anniv.記念 3回限定 ジュエル 7500個 ・4.5th Anniv.記念 4回限定 ジュエル 1500個 販売期間 8/24 12:00 ～ 9/30 4:59"),
    { id: 3509, title: "", postAt: Date.UTC(2026, 9, 26, 3) / 1000, text: "販売内容 ・新育成シナリオ公開記念 4回限定 ジュエル 1500個 ・新育成シナリオ公開記念 2回限定 ジュエル 7500個 販売期間 10/26 12:00 ～ 11/30 4:59" },
    { id: 2604, title: "", postAt: Date.UTC(2025, 5, 27, 3) / 1000, text: "・新育成シナリオ公開記念 2回限定 ジュエル 8250個（WebStore限定） 販売期間 6/27 12:00 ～ 7/31 4:59" },
  ]);
  const packs = mergeJewelPacks(jewelPacksFromCsv(CSV), periods);
  const fromNotice = packs.filter((p) => p.url.includes("umamusume.jp"));
  assert.deepEqual(
    fromNotice.map((p) => [p.sale, p.jewels, p.count, p.startKr, p.endKr]),
    [
      ["새 시나리오 공개 기념", 7500, 2, dayOfYmd(2026, 10, 26) + 476, dayOfYmd(2026, 11, 29) + 476],
      ["새 시나리오 공개 기념", 1500, 4, dayOfYmd(2026, 10, 26) + 476, dayOfYmd(2026, 11, 29) + 476],
    ],
  );
  // 시트에 있는 4.5주년은 공지로 다시 만들지 않는다 (시트의 2회가 그대로)
  assert.equal(packs.filter((p) => p.sale === "4.5주년 기념" && p.jewels === 7500).length, 1);
  assert.equal(packs.find((p) => p.sale === "4.5주년 기념" && p.jewels === 7500)!.count, 2);
  // WebStore 한정(8250)은 넣지 않는다
  assert.ok(packs.every((p) => p.jewels !== 8250));
  // 스냅샷과 합쳐도 같은 판매는 한 번만
  assert.equal(unionPacks(packs, packs).length, packs.length);
});

test("판매 예정 흑우팩은 시작 4달 전부터 보인다", () => {
  assert.equal(jewelPackRevealFrom(dayOfYmd(2027, 2, 17)), dayOfYmd(2026, 10, 17));
  assert.equal(jewelPackRevealFrom(dayOfYmd(2027, 4, 16)), dayOfYmd(2026, 12, 16));
  // 4달 전 달에 같은 날이 없으면 그달 말일
  assert.equal(jewelPackRevealFrom(dayOfYmd(2027, 6, 30)), dayOfYmd(2027, 2, 28));
  const today = dayOfYmd(2026, 12, 8);
  const s = (start: [number, number, number], end: [number, number, number]) => ({ startKr: dayOfYmd(...start), endKr: dayOfYmd(...end) });
  const halfAnniv = s([2026, 12, 13], [2027, 1, 18]);
  const onsen = s([2027, 2, 17], [2027, 3, 18]);
  const newYear = s([2027, 4, 16], [2027, 6, 18]);
  const island = s([2026, 10, 16], [2026, 11, 18]);
  assert.equal(jewelPackVisible(halfAnniv, today, null), true);
  assert.equal(jewelPackVisible(onsen, today, null), true);
  assert.equal(jewelPackVisible(newYear, today, null), false);
  assert.equal(jewelPackVisible(island, today, null), false);
  assert.equal(jewelPackVisible(newYear, dayOfYmd(2026, 12, 15), null), false);
  assert.equal(jewelPackVisible(newYear, dayOfYmd(2026, 12, 16), null), true);
});

test("유료 선택권 패키지의 쥬얼과 가격을 흑우팩 판매로 바꾸고 랜덤뽑기권은 넣지 않는다", async () => {
  const { selectPackSales } = await import("../lib/shopBuild.ts");
  const item = {
    id: "paid-select-train-20324-3만원",
    lane: "train" as const,
    kind: "select" as const,
    paid: true,
    name: "4.5주년 기념 ★3 선택권",
    how: "3만원 패키지 (쥬얼 1,500개 포함, 1회 구매)",
    startJp: 20324,
    endJp: 20360,
    startKr: 20800,
    endKr: 20836,
    krConfirmed: false,
    count: 1,
    scope: null,
    url: "u",
    sourceLabel: "보상 시트",
  };
  const random = { ...item, id: "confirmed-train-1", kind: "random" as const, how: "유료 쥬얼 1,500개 10연 · 1인 1회" };
  const [s, ...rest] = selectPackSales([item, random, { ...item, id: "b", how: "10만원 패키지 (쥬얼 5,000개 포함, 1회 구매)", endKr: null }]);
  assert.deepEqual(
    { id: s.id, sale: s.sale, jewels: s.jewels, count: s.count, priceKrw: s.priceKrw, title: s.title, startKr: s.startKr, endKr: s.endKr },
    { id: item.id, sale: "4.5주년 기념", jewels: 1500, count: 1, priceKrw: 30_000, title: "★3 선택권 3만원 패키지", startKr: 20800, endKr: 20836 },
  );
  assert.equal(rest.length, 1);
  assert.equal(rest[0].jewels, 5000);
  assert.equal(rest[0].priceKrw, 100_000);
  assert.equal(rest[0].endKr, 20800 + 29);
  // 계산에는 유료 쥬얼로 들어간다
  const p = plan({ today: 20790, target: 20810, paid: 0, free: 0, trainTickets: 0, supportTickets: 0, monthly: false, pass: "none", teamClass: 0, incomes: [], jewelPacks: [s], jewelPackBuys: { [s.id]: 1 } });
  assert.equal(p.packPaid, 1500);
});

test("연도가 없는 판매 기간은 게시일에 가까운 연도로 읽는다", () => {
  const read = (postAt: number, period: string) =>
    parseJewelPackPeriods([{ id: 1, title: "", text: `・新年記念 3回限定 ジュエル 7500個 販売期間 ${period}`, postAt }]).map((p) => [p.startJp, p.endJp]);
  // 12월 공지의 1월 판매는 다음 해
  assert.deepEqual(read(Date.UTC(2026, 11, 28, 3) / 1000, "1/1 12:00 ～ 1/31 4:59"), [[dayOfYmd(2027, 1, 1), dayOfYmd(2027, 1, 30)]]);
  // 1월 공지의 12월 판매는 지난해
  assert.deepEqual(read(Date.UTC(2027, 0, 4, 3) / 1000, "12/26 12:00 ～ 1/31 4:59"), [[dayOfYmd(2026, 12, 26), dayOfYmd(2027, 1, 30)]]);
});
