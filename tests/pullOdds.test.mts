import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf, atLeastOne, exchanges, expectedCount, formatChance } from "../lib/pullOdds.ts";

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test("atLeastOne은 1 − (1 − p)^n", () => {
  // 0.75% 카드를 200회: 1 − 0.9925^200
  close(atLeastOne(7500, 200), 1 - Math.pow(0.9925, 200));
  close(atLeastOne(7500, 1), 0.0075);
  assert.equal(atLeastOne(0, 100), 0);
  assert.equal(atLeastOne(7500, 0), 0);
});

test("expectedCount는 확률 × 횟수", () => {
  close(expectedCount(7500, 200), 1.5);
  assert.equal(expectedCount(7500, 0), 0);
});

test("exchanges는 천장 횟수마다 1장", () => {
  assert.equal(exchanges(199, 200), 0);
  assert.equal(exchanges(200, 200), 1);
  assert.equal(exchanges(450, 200), 2);
  assert.equal(exchanges(0, 200), 0);
});

test("allOf: 한 장이면 atLeastOne과 같다", () => {
  close(allOf([7500], 150), atLeastOne(7500, 150));
});

test("allOf: 두 장은 포함·배제 1 − 2(1−p)^n + (1−2p)^n", () => {
  const p = 0.0075;
  const n = 150;
  close(allOf([7500, 7500], n), 1 - 2 * Math.pow(1 - p, n) + Math.pow(1 - 2 * p, n));
  // 독립으로 곱한 값보다 작다 (한 번에 한 장만 나오므로)
  assert.ok(allOf([7500, 7500], n) < atLeastOne(7500, n) ** 2);
});

test("allOf: 천장 교환 1장이면 두 장 중 하나만 나와도 된다", () => {
  const p = 0.0075;
  const n = 200;
  // 둘 다 안 나올 확률만 빼면 된다
  close(allOf([7500, 7500], n, 1), 1 - Math.pow(1 - 2 * p, n));
  assert.equal(allOf([7500, 7500], n, 2), 1);
});

test("allOf: 세 장도 직접 센 값과 같다", () => {
  const rates = [7500, 5000, 3000];
  const ps = rates.map((r) => r / 1_000_000);
  const n = 120;
  const none = (idx: number[]) => Math.pow(1 - idx.reduce((s, i) => s + ps[i], 0), n);
  const expected = 1 - none([0]) - none([1]) - none([2]) + none([0, 1]) + none([0, 2]) + none([1, 2]) - none([0, 1, 2]);
  close(allOf(rates, n), expected);
});

test("formatChance는 반올림으로 확정·불가처럼 보이지 않게 한다", () => {
  assert.equal(formatChance(1), "100%");
  assert.equal(formatChance(0), "0%");
  assert.equal(formatChance(0.9999), "99.9% 이상");
  assert.equal(formatChance(0.0001), "0.1% 미만");
  assert.equal(formatChance(0.4567), "45.7%");
});
