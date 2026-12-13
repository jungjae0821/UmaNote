import assert from "node:assert/strict";
import { test } from "node:test";
import { EFFECT, effectByLevel, effectsAtLevel, facilityRow, friendshipGain, limitBreakLevels, splitUnique } from "../lib/supportCompare.ts";
import { TRAINING_SCENARIOS } from "../lib/trainingValues.ts";

// 키타산 블랙 [불타올라라, 축제의 불꽃](30028)의 원본 효과 줄 일부
const FRIENDSHIP = [1, 10, -1, -1, -1, -1, 20, 20, -1, -1, 25, -1];
const SPECIALTY = [19, -1, -1, -1, -1, -1, -1, -1, -1, -1, 40, 80];

test("돌파 레벨은 R 20~40 · SR 25~45 · SSR 30~50", () => {
  assert.deepEqual(limitBreakLevels(3), [30, 35, 40, 45, 50]);
  assert.deepEqual(limitBreakLevels(2), [25, 30, 35, 40, 45]);
  assert.deepEqual(limitBreakLevels(1), [20, 25, 30, 35, 40]);
});

test("effectByLevel은 정해진 칸 사이를 직선으로 잇고 버림한다", () => {
  const f = effectByLevel(FRIENDSHIP);
  assert.equal(f.length, 51);
  assert.equal(f[1], 10);
  assert.equal(f[25], 20);
  assert.equal(f[30], 20);
  // 20 → 25 (Lv30~45): Lv35 21.67, Lv40 23.33
  assert.equal(f[35], 21);
  assert.equal(f[40], 23);
  assert.equal(f[45], 25);
  assert.equal(f[50], 25);
});

test("처음 값이 나오기 전 레벨은 0", () => {
  const s = effectByLevel(SPECIALTY);
  assert.equal(s[30], 0);
  assert.equal(s[44], 0);
  assert.equal(s[45], 40);
  assert.equal(s[48], 64);
  assert.equal(s[50], 80);
});

test("고유 효과는 해금 레벨부터 더하고, 우정 보너스는 곱해서 합친다", () => {
  const unique = { level: 30, effects: [{ type: EFFECT.training, value: 5 }, { type: EFFECT.friendship, value: 10 }] };
  const rows = [FRIENDSHIP, [8, 5, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]];
  assert.deepEqual(effectsAtLevel(rows, 25, unique), { 1: 20, 8: 5 });
  // 우정 20%와 고유 10%: 1.2 × 1.1 = 1.32
  const at30 = effectsAtLevel(rows, 30, unique);
  assert.ok(Math.abs(at30[1] - 32) < 1e-9);
  assert.equal(at30[8], 10);
});

test("friendshipGain: 효과가 없으면 기본값 × 1.2 × 1.05", () => {
  const row = facilityRow(TRAINING_SCENARIOS[0].values, 1, "speed"); // URA Lv1 스피드: 11, 0, 6, 0, 0, 4
  const g = friendshipGain({}, row);
  // 11 × 1.26 = 13.86, 6 × 1.26 = 7.56, 4 × 1.26 = 5.04
  assert.deepEqual(g.stats, [13, 0, 7, 0, 0]);
  assert.equal(g.skillPt, 5);
  assert.equal(g.total, 20);
});

test("friendshipGain: 스탯 보너스는 기본값이 있는 능력치에만 붙는다", () => {
  const row = facilityRow(TRAINING_SCENARIOS[0].values, 1, "speed");
  const g = friendshipGain({ [EFFECT.friendship]: 25, [EFFECT.motivation]: 30, [EFFECT.training]: 10, [EFFECT.speedBonus]: 1, [EFFECT.gutsBonus]: 2, [EFFECT.skillPtBonus]: 1 }, row);
  // 배율 = 1.1 × (1 + 0.2 × 1.3) × 1.25 × 1.05 = 1.8191...
  const m = 1.1 * 1.26 * 1.25 * 1.05;
  assert.deepEqual(g.stats, [Math.floor(12 * m), 0, Math.floor(6 * m), 0, 0]);
  assert.equal(g.skillPt, Math.floor(5 * m));
});

test("모든 시나리오 표는 Lv1~5, 시설 5줄, 7칸", () => {
  for (const s of TRAINING_SCENARIOS) {
    assert.equal(s.values.length, 5, s.name);
    for (const lv of s.values) {
      assert.equal(lv.length, 5, s.name);
      for (const row of lv) assert.equal(row.length, 7, s.name);
    }
  }
  assert.equal(new Set(TRAINING_SCENARIOS.map((s) => s.key)).size, TRAINING_SCENARIOS.length);
});

test("splitUnique: 우정도 조건 고유 효과는 풀어 넣고, 특기 외 조건은 빼고, 나머지 조건부는 알린다", () => {
  const known = new Set([1, 2, 8, 19]);
  assert.deepEqual(splitUnique([{ type: 101, value: 80, value_1: 1, value_2: 10, value_3: 8, value_4: 5 }], known), {
    effects: [
      { type: 1, value: 10 },
      { type: 8, value: 5 },
    ],
    conditional: false,
  });
  assert.deepEqual(splitUnique([{ type: 19, value: 20 }, { type: 102, value: 80 }], known), { effects: [{ type: 19, value: 20 }], conditional: false });
  assert.equal(splitUnique([{ type: 113, value: 28, value_1: 30 }], known).conditional, true);
});
