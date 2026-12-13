import assert from "node:assert/strict";
import { test } from "node:test";
import { planTargets, pullDay, type PlanInput } from "../lib/jewelPlan.ts";

const base: Omit<PlanInput, "target"> = {
  today: 100,
  paid: 0,
  free: 0,
  trainTickets: 0,
  supportTickets: 0,
  monthly: false,
  pass: "none",
  teamClass: 0,
  incomes: [],
};

test("앞 픽업에서 쓴 쥬얼을 빼고 다음 픽업을 계산한다", () => {
  // 101일: 데일리 2일(오늘·시작일) 100 → 30,100. 200회 = 30,000 쥬얼
  const [a, b] = planTargets({ ...base, free: 30_000 }, [
    { start: 101, lane: "train", paidOnly: false, pulls: 200 },
    { start: 111, lane: "support", paidOnly: false, pulls: 200 },
  ]);
  assert.equal(a.available, 200);
  assert.equal(a.pulled, 200);
  assert.equal(a.after.free, 100);
  // 111일 총량 30,000 + 데일리 12일 600 + 로그인 1주 (plan 결과 사용) - 30,000
  assert.equal(b.before.free, b.plan.free - 30_000);
  assert.equal(b.shortPulls, 200 - b.available);
  assert.equal(b.shortJewels, b.shortPulls * 150 - (b.before.free % 150));
});

test("레인 티켓을 먼저 쓰고 쥬얼은 무료부터 쓴다", () => {
  const [a, b] = planTargets({ ...base, free: 300, paid: 3000, trainTickets: 5, supportTickets: 4 }, [
    { start: 101, lane: "train", paidOnly: false, pulls: 10 },
    { start: 101, lane: "support", paidOnly: false, pulls: 4 },
  ]);
  assert.equal(a.fromTickets, 5);
  // 5회 × 150 = 750: 무료 400(300+데일리 2일 100) 다 쓰고 유료 350
  assert.equal(a.after.free, 0);
  assert.equal(a.after.paid, 2650);
  assert.equal(a.after.trainTickets, 0);
  assert.equal(a.after.supportTickets, 4);
  assert.equal(b.fromTickets, 4);
  assert.equal(b.after.paid, 2650);
});

test("유료 전용 픽업은 유료 쥬얼만 쓰고 티켓은 남긴다", () => {
  const [a] = planTargets({ ...base, free: 9000, paid: 1500, trainTickets: 10 }, [{ start: 101, lane: "train", paidOnly: true, pulls: 20 }]);
  assert.equal(a.available, 10);
  assert.equal(a.pulled, 10);
  assert.equal(a.fromTickets, 0);
  assert.equal(a.after.paid, 0);
  assert.equal(a.after.trainTickets, 10);
  assert.equal(a.shortJewels, 1500);
});

test("0회 계획은 쓰지 않고 확인만 한다", () => {
  const [a, b] = planTargets({ ...base, free: 1500 }, [
    { start: 101, lane: "train", paidOnly: false, pulls: 0 },
    { start: 101, lane: "train", paidOnly: false, pulls: 3 },
  ]);
  assert.equal(a.pulled, 0);
  assert.equal(a.after.free, a.before.free);
  assert.equal(b.pulled, 3);
});

test("픽업 무료 뽑기를 가장 먼저 쓰고, 남은 무료 뽑기는 다음 픽업으로 넘기지 않는다", () => {
  const [a, b] = planTargets({ ...base, free: 1500, supportTickets: 3 }, [
    { start: 101, lane: "support", paidOnly: false, pulls: 105, freePulls: 100 },
    { start: 101, lane: "support", paidOnly: false, pulls: 0, freePulls: 0 },
  ]);
  // 101일: 1,600 쥬얼 → 10회, 티켓 3장, 무료 100회
  assert.equal(a.available, 113);
  assert.equal(a.fromFree, 100);
  assert.equal(a.fromTickets, 3);
  assert.equal(a.after.free, 1600 - 2 * 150);
  assert.equal(a.after.supportTickets, 0);
  assert.equal(b.freePulls, 0);
  assert.equal(b.available, Math.floor(b.before.free / 150));
});

test("계획이 무료 뽑기보다 적으면 티켓과 쥬얼은 쓰지 않는다", () => {
  const [a] = planTargets({ ...base, free: 3000, trainTickets: 5 }, [{ start: 101, lane: "train", paidOnly: false, pulls: 8, freePulls: 11 }]);
  assert.equal(a.fromFree, 8);
  assert.equal(a.fromTickets, 0);
  assert.equal(a.after.trainTickets, 5);
  assert.equal(a.after.free, a.before.free);
});

test("유료 전용 픽업에는 무료 뽑기를 넣지 않는다", () => {
  const [a] = planTargets({ ...base, paid: 1500 }, [{ start: 101, lane: "train", paidOnly: true, pulls: 20, freePulls: 50 }]);
  assert.equal(a.available, 10);
  assert.equal(a.fromFree, 0);
});

test("이미 시작한 픽업은 오늘 가진 양으로 계산한다", () => {
  // 시작일(95)이 오늘(100)보다 앞이어도 지난 날을 빼지 않고 지금 보유량 그대로 쓴다
  const [a, b] = planTargets({ ...base, free: 1_500 }, [
    { start: 95, lane: "train", paidOnly: false, pulls: 10 },
    { start: 101, lane: "train", paidOnly: false, pulls: 0 },
  ]);
  assert.equal(a.plan.days, 0);
  assert.equal(a.before.free, 1_500);
  assert.equal(a.pulled, 10);
  assert.equal(a.after.free, 0);
  // 다음 픽업에는 오늘·시작일 데일리 100만 남는다
  assert.equal(b.before.free, 100);
});

test("진행 중인 픽업은 마지막 날 05:00 데일리·선물까지 받고 뽑는다", () => {
  const gift = { id: "g", source: "gift" as const, name: "선물", startKr: 101, endKr: 101, free: 600, trainTickets: 0, supportTickets: 0 };
  // 오늘(게임 날짜) 100, 오늘 데일리는 이미 받음. 픽업은 99일에 시작해 101일 11:59에 끝난다
  const [a] = planTargets({ ...base, free: 1_000, todayDailyDone: true, incomes: [gift] }, [{ start: 99, end: 101, lane: "train", paidOnly: false, pulls: 10 }]);
  assert.equal(a.plan.dailyDays, 1);
  assert.equal(a.plan.giftFree, 600);
  assert.equal(a.before.free, 1_000 + 50 + 600);
});

test("pullDay: 시작 전이면 시작일, 시작했으면 마지막 날", () => {
  assert.equal(pullDay({ start: 105, end: 110 }, 100), 105);
  assert.equal(pullDay({ start: 100, end: 110 }, 100), 110);
  assert.equal(pullDay({ start: 95, end: 110 }, 100), 110);
  assert.equal(pullDay({ start: 95 }, 100), 100);
});

test("진행 중인 픽업을 먼저 돌려도 뒤 픽업 시작일까지 받은 몫으로만 뽑는다", () => {
  // 진행 중(90~120일)인 픽업을 먼저, 105일에 시작하는 픽업을 다음에 고른다
  const [a, b] = planTargets({ ...base, free: 0 }, [
    { start: 90, end: 120, lane: "train", paidOnly: false, pulls: 1000 },
    { start: 105, lane: "support", paidOnly: false, pulls: 0 },
  ]);
  // 앞 픽업은 105일까지 받은 몫만 쓰므로 뒤 픽업 시작 때 쥬얼이 음수가 되지 않는다
  assert.equal(a.plan.free, b.plan.free);
  assert.ok(b.before.free >= 0 && b.before.free < 150);
});
