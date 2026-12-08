import assert from "node:assert/strict";
import { test } from "node:test";
import { jewelPacksBetween, plan, pullsFor, type JewelPackSale, type PlanInput } from "../lib/jewelPlan.ts";
import { jewelPacksFromCsv } from "../lib/shopBuild.ts";
import fs from "node:fs";

const dayOfYmd = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
const JEWEL_PACKS: JewelPackSale[] = JSON.parse(fs.readFileSync(new URL("../lib/data/shop.json", import.meta.url), "utf8")).jewelPacks;

// 보상 시트 `패키지(선택권,흑우팩)` 탭과 같은 모양: A~D 선택권, F~J 흑우팩
const CSV = [
  `"","","이름","","","","","이름","","출처"`,
  `"25. 08. 24","26. 12. 13","4.5주년 기념 3성 선택권(3만원)","1,500","","25. 08. 24","26. 12. 13","4.5주년 기념 7500 쥬얼","7,500","https://gamewith.jp/uma-musume/article/show/513813"`,
  `"","","","","","25. 08. 24","26. 12. 13","4.5주년 기념 7500 쥬얼","7,500",""`,
  `"","","","","","25. 08. 24","26. 12. 13","4.5주년 기념 1500 쥬얼","1,500",""`,
  `"","","","","","25. 08. 24","26. 12. 13","4.5주년 기념 8250 쥬얼","","Cygames WebStore 한정(한섭 도입여부 불분명)"`,
  `"","","","","","25. 10. 29","27. 02. 17","온천 7500 쥬얼","7,500","https://gamewith.jp/uma-musume/article/show/523065"`,
].join("\n");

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

const sale = (id: string, startKr: number, jewels: number, count: number): JewelPackSale => ({ id, sale: id, startJp: startKr - 476, startKr, jewels, count, url: "" });
const sales = [sale("past", 100, 7500, 3), sale("big", 110, 7500, 3), sale("small", 110, 1500, 4), sale("onTarget", 130, 7500, 2), sale("late", 131, 7500, 3)];

test("흑우팩은 오늘 다음 날부터 목표 시작일까지 시작하는 판매만, 구매 가능 횟수까지만 센다", () => {
  const got = jewelPacksBetween(sales, { past: 3, big: 9, small: 2, onTarget: 1, late: 3 }, 100, 130);
  assert.deepEqual(got.map((s) => [s.id, s.bought]), [["big", 3], ["small", 2], ["onTarget", 1]]);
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
