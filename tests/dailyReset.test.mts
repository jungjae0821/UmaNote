import assert from "node:assert/strict";
import { test } from "node:test";
import { accrue, accrueCircle, dailyDoneToday, gameDay } from "../lib/dailyReset.ts";

// 한국 시간을 ms로
const kst = (iso: string) => Date.parse(`${iso}+09:00`);

test("05:00 전까지는 전날 게임 날짜다", () => {
  assert.equal(gameDay(kst("2026-11-25T04:59:59")), gameDay(kst("2026-11-24T05:00:00")));
  assert.equal(gameDay(kst("2026-11-25T05:00:00")), gameDay(kst("2026-11-24T05:00:00")) + 1);
});

test("입력한 날의 데일리는 입력값에 들어 있다고 보고, 다음 날 05:00에는 더하지 않는다", () => {
  assert.deepEqual(accrue(kst("2026-11-24T06:00:00"), kst("2026-11-25T04:30:00"), false), { days: 0, jewels: 0 });
  assert.deepEqual(accrue(kst("2026-11-24T23:00:00"), kst("2026-11-25T05:00:00"), false), { days: 0, jewels: 0 });
});

test("그 다음 날부터 끝난 날마다 데일리 50씩 더한다", () => {
  // 11/25 데일리가 11/26 05:00에 더해진다
  assert.deepEqual(accrue(kst("2026-11-24T23:00:00"), kst("2026-11-26T05:00:00"), false), { days: 1, jewels: 50 });
  // 11/24 03:00은 11/23 게임 날짜. 11/24·25·26 세 날이 끝났다
  assert.deepEqual(accrue(kst("2026-11-24T03:00:00"), kst("2026-11-27T12:00:00"), false), { days: 3, jewels: 150 });
});

test("월정액이면 하루 50을 더 받는다", () => {
  assert.deepEqual(accrue(kst("2026-11-24T10:00:00"), kst("2026-11-27T10:00:00"), true), { days: 2, jewels: 200 });
});

test("시계가 뒤로 가면 0", () => {
  assert.deepEqual(accrue(kst("2026-11-26T10:00:00"), kst("2026-11-24T10:00:00"), false), { days: 0, jewels: 0 });
});

test("입력한 게임 날짜 안에서만 오늘 데일리를 받은 것으로 본다", () => {
  assert.equal(dailyDoneToday(kst("2026-11-24T06:00:00"), kst("2026-11-25T04:59:00")), true);
  assert.equal(dailyDoneToday(kst("2026-11-24T06:00:00"), kst("2026-11-25T05:00:00")), false);
});

test("입력한 뒤 지나간 매달 1일마다 서클 월간 보상을 더한다", () => {
  const at = (y: number, m: number, d: number, h: number) => Date.UTC(y, m - 1, d, h - 9);
  // 11/20에 입력 → 12/1 05:00이 지나면 한 번, 1/1 05:00이 지나면 두 번
  assert.deepEqual(accrueCircle(at(2026, 11, 20, 12), at(2026, 12, 1, 4), "A+"), { months: 0, jewels: 0 });
  assert.deepEqual(accrueCircle(at(2026, 11, 20, 12), at(2026, 12, 1, 6), "A+"), { months: 1, jewels: 1800 });
  assert.deepEqual(accrueCircle(at(2026, 11, 20, 12), at(2027, 1, 2, 6), "SS"), { months: 2, jewels: 6000 });
  // 1일에 입력했으면 그날 몫은 입력값에 들어 있다
  assert.deepEqual(accrueCircle(at(2026, 12, 1, 9), at(2026, 12, 20, 9), "A+"), { months: 0, jewels: 0 });
  // 서클 랭크를 고르지 않으면 더하지 않는다
  assert.deepEqual(accrueCircle(at(2026, 11, 20, 12), at(2027, 1, 2, 6), ""), { months: 0, jewels: 0 });
});
