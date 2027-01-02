import assert from "node:assert/strict";
import { test } from "node:test";
import { applyKrMaster, KR_MASTER, type KrMasterData } from "../lib/krMaster.ts";
import { fixKo } from "../lib/koName.ts";
import { normName } from "../lib/krSchedule.ts";
import type { Income } from "../lib/jewelPlan.ts";

const row = (id: string, startKr: number, extra: Partial<Income> = {}): Income => ({
  id, source: "limited", name: id, startKr, endKr: startKr, free: 100, trainTickets: 0, supportTickets: 0, ...extra,
});

const master: KrMasterData = {
  coversUntilKr: 100,
  rows: [
    { id: "story-1", source: "story", name: "스토리 이벤트 「에스푸아르 시티의 꿈」", startKr: 50, endKr: 60, free: 2910, trainTickets: 2, supportTickets: 2 },
    { id: "mission-9", source: "limited", name: "가을의 GⅠ 기념 미션 · 국화상", startKr: 70, endKr: 77, free: 150, trainTickets: 0, supportTickets: 0 },
    { id: "login-5-1", source: "login", name: "기념 로그인 보너스 (1일차)", startKr: 80, endKr: 80, free: 300, trainTickets: 0, supportTickets: 0, loginDay: 1 },
  ],
};

test("DB가 다루는 날까지는 시트·일본 추정 보상을 DB 값으로 바꾼다", () => {
  const out = applyKrMaster([
    row("sheet-story-1", 50, { source: "story", category: "story", free: 2000 }),
    row("sheet-campaign-1", 80, { source: "login", category: "sheet-extra", free: 500 }),
  ], master);
  assert.deepEqual(out.map((i) => i.id), ["story-1", "mission-9", "login-5-1"]);
  assert.equal(out[0].free, 2910);
  assert.equal(out[0].source, "story");
  assert.equal(out[2].source, "login");
});

test("DB에 없는 운영 선물·캐릭터 스토리·시나리오 평가점 보상은 남긴다", () => {
  const out = applyKrMaster([
    row("operator-news-1", 20, { source: "gift", category: "operator-gift" }),
    row("character-story-1", 30, { category: "character-story" }),
    row("sheet-campaign-2", 40, { category: "sheet-extra", name: "시나리오 평가점 보상" }),
  ], master);
  assert.deepEqual(out.map((i) => i.id).filter((id) => !master.rows.some((r) => r.id === id)), ["operator-news-1", "character-story-1", "sheet-campaign-2"]);
});

test("GⅠ 미션은 DB에 같은 날 GⅠ 미션이 있을 때만 바꾼다 (한국 DB는 다음 해에 쓸 미션의 날짜를 비워 둔다)", () => {
  const out = applyKrMaster([
    row("sheet-g1-1", 70, { category: "g1", name: "가을 G1 미션 - 국화상" }),
    row("sheet-g1-2", 90, { category: "g1", name: "봄의 GⅠ 캠페인 - 오사카배" }),
  ], master);
  const ids = out.map((i) => i.id);
  assert.ok(!ids.includes("sheet-g1-1"));
  assert.ok(ids.includes("mission-9"));
  assert.ok(ids.includes("sheet-g1-2"));
});

test("DB가 다루는 날 뒤의 보상은 그대로 둔다", () => {
  const out = applyKrMaster([row("sheet-story-9", 101, { source: "story", category: "story" })], master);
  assert.ok(out.some((i) => i.id === "sheet-story-9"));
});

test("DB 보상 이름에도 사이트 표기 교정을 적용한다", () => {
  const out = applyKrMaster([], master);
  assert.equal(out[0].name, "스토리 이벤트 「에스포와르 시티의 꿈」");
});

test("에스푸아르 시티는 에스포와르 시티로 표기하고, 카페 공지의 예전 표기와도 같은 이름으로 본다", () => {
  assert.equal(fixKo("에스푸아르 시티"), "에스포와르 시티");
  assert.equal(normName("에스푸아르 시티"), normName("에스포와르 시티"));
});

test("스냅숏: 셀렉트 픽업 일정과 보상이 DB가 다루는 날 안에 있다", () => {
  assert.ok(KR_MASTER.selectPickups.length > 0);
  for (const s of KR_MASTER.selectPickups) {
    assert.ok(s.endTs > s.startTs, `${s.id} 기간`);
    assert.ok(s.lane === "train" || s.lane === "support");
  }
  assert.ok(KR_MASTER.rows.every((r) => r.startKr <= KR_MASTER.coversUntilKr && r.endKr >= r.startKr));
  // 2027-01-08 4.5th Anniv. 셀렉트 픽업
  assert.ok(KR_MASTER.selectPickups.some((s) => s.id === 30371));
});
