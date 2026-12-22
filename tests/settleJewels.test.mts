import assert from "node:assert/strict";
import { test } from "node:test";
import { dailyDoneToday } from "../lib/dailyReset.ts";
import { currentJewels, settleJewels } from "../lib/jewels.ts";

// 한국 시간을 ms로
const kst = (iso: string) => Date.parse(`${iso}+09:00`);
const saved = { paid: 100, free: 1000, savedAt: kst("2026-10-20T12:00:00") };
const now = kst("2026-12-22T12:00:00");
const off = { monthly: false, circleRank: "" } as const;

test("서클 랭크를 새로 골라도 지난 달 보상을 소급하지 않는다", () => {
  const before = currentJewels(saved, off, now);
  const after = currentJewels(settleJewels(saved, off, now), { ...off, circleRank: "SS" }, now);
  assert.equal(after.free, before.free);
  assert.equal(after.paid, 100);
});

test("월정액을 켰다 꺼도 보유량이 그대로이고 오늘 데일리는 앞으로 받을 몫으로 남는다", () => {
  const before = currentJewels(saved, off, now);
  const on = settleJewels(saved, off, now);
  const back = settleJewels(on, { ...off, monthly: true }, now);
  assert.equal(currentJewels(back, off, now).free, before.free);
  assert.equal(dailyDoneToday(back.savedAt, now), false);
  // 다음 날에는 확정한 날의 데일리가 한 번만 더해진다
  const next = kst("2026-12-23T12:00:00");
  assert.equal(currentJewels(back, off, next).free, currentJewels(saved, off, next).free);
});

test("1일에 확정해도 서클 보상이 두 번 들어가지 않는다", () => {
  const calc = { monthly: false, circleRank: "A" } as const;
  const first = kst("2026-12-01T12:00:00");
  assert.equal(currentJewels(settleJewels(saved, calc, first), calc, first).free, currentJewels(saved, calc, first).free);
});

test("오늘 입력한 값은 확정할 것이 없다", () => {
  const today = { ...saved, savedAt: kst("2026-12-22T06:00:00") };
  assert.equal(settleJewels(today, off, now), today);
});
