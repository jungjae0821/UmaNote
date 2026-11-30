import assert from "node:assert/strict";
import { test } from "node:test";
import type { PoolCard } from "../lib/gachaPool.ts";
import { buildStepOdds, pullStep, STEP_RATES } from "../lib/stepUp.ts";

const card = (id: number, rarity: number): PoolCard => ({ id, name: String(id), title: "", rarity, weight: 0, pickup: false, art: "" });
const chosen = Array.from({ length: 10 }, (_, i) => card(100 + i, 3));
const mid = [card(1, 2), card(2, 2), card(3, 2)];
const low = [card(4, 1), card(5, 1)];

test("일반 칸은 고른 10종 3%, ★2 18%, ★1 79%를 등급 안에서 똑같이 나눈다", () => {
  const { normal } = buildStepOdds(chosen, mid, low);
  assert.equal(normal.total, STEP_RATES.top + STEP_RATES.mid + STEP_RATES.low);
  const w = (id: number) => {
    const i = normal.cards.findIndex((c) => c.id === id);
    return normal.cum[i] - (i > 0 ? normal.cum[i - 1] : 0);
  };
  assert.equal(w(100), STEP_RATES.top / 10);
  assert.equal(w(1), STEP_RATES.mid / 3);
  assert.equal(w(4), STEP_RATES.low / 2);
  // 고르지 않은 ★3은 표에 없다
  assert.ok(normal.cards.every((c) => c.rarity !== 3 || c.id >= 100));
});

test("단계마다 10번째 칸 특전을 지킨다", () => {
  const odds = buildStepOdds(chosen, mid, low);
  // 난수 0.999… = 표의 맨 끝(★1)을 뽑게 해서 특전이 끼어드는지 본다
  const rand = () => 0.9999;
  const midStep = pullStep(odds, "mid", chosen[3], rand);
  assert.equal(midStep.length, 10);
  assert.equal(midStep[8].rarity, 1);
  assert.ok(midStep[9].rarity >= 2);
  const topStep = pullStep(odds, "top", chosen[3], rand);
  assert.ok(chosen.some((c) => c.id === topStep[9].id));
  const pickStep = pullStep(odds, "pick", chosen[3], rand);
  assert.equal(pickStep[9].id, 103);
});
