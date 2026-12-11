import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applySheetRewards, applySheetSchedule, SHEET_REWARDS, sheetCmReward, sheetLohReward } from "../lib/sheetRewards.ts";
import { catalogIncomes, mergeIncomes, type RewardRecord } from "../lib/rewardCatalog.ts";
import { supplementalIncomes } from "../lib/rewardSupplement.ts";
import { competitionIncomes, EMPTY_COMPETITION, giftIncomes, type CmResult } from "../lib/jewelSources.ts";
import { plan, type PlanInput } from "../lib/jewelPlan.ts";

const snapshot = JSON.parse(readFileSync(new URL("../lib/data/rewards.json", import.meta.url), "utf8")) as { rows: RewardRecord[] };
const baseline = mergeIncomes(catalogIncomes(snapshot.rows), supplementalIncomes());
const applied = applySheetRewards(baseline);
const base: PlanInput = { today: 100, target: 130, paid: 0, free: 0, trainTickets: 0, supportTickets: 0, monthly: false, pass: "none", teamClass: 0, incomes: [] };

test("사용자 시트 206개 개최 행과 패스 2종을 보존한다", () => {
  assert.equal(SHEET_REWARDS.rows.length, 206);
  assert.deepEqual(Object.fromEntries([...new Set(SHEET_REWARDS.rows.map(r => r.category))].map(c => [c, SHEET_REWARDS.rows.filter(r => r.category === c).length])),
    { cm: 20, loh: 11, story: 23, legend: 26, research: 20, exam: 8, masters: 9, g1: 64, "character-story": 25 });
  for (const r of SHEET_REWARDS.rows.filter(r => !["cm", "loh", "legend"].includes(r.category))) {
    const income = applied.find(i => i.id === r.id)!;
    assert.ok(income, `${r.sheet}!${r.row}`);
    for (const key of ["free", "trainTickets", "supportTickets", "rainbowShards", "startKr"] as const) assert.equal(income[key], r[key], `${r.sheet}!${r.row} ${key}`);
  }
});

test("스토리·인자연구·기능시험·마스터즈 합계를 교체하고 부속 미션을 중복 계산하지 않는다", () => {
  assert.equal(applied.find(r => r.id === "sheet-story-3")!.free, 2910);
  assert.equal(applied.find(r => r.id === "sheet-exam-2")!.free, 2000);
  assert.equal(applied.find(r => r.id === "sheet-research-3")!.free, 1200);
  assert.equal(applied.find(r => r.id === "sheet-masters-3")!.free, 4500);
  assert.ok(!applied.some(r => ["story-1034", "exam-6", "exam-first-clear-6", "mission-2200142", "research-5", "masters-2"].includes(r.id)));
  // Different transliterations in the workbook must not duplicate the character.
  assert.ok(!applied.some(r => ["character-story-1121", "character-story-1117", "character-story-1079"].includes(r.id)));
  assert.ok(applied.some(r => r.id === "character-story-1073")); // New character absent from the workbook.
  assert.deepEqual(applySheetRewards(applied), applied);
});

test("기존 운영 선물·로그인·보상표가 없는 종류는 유지한다", () => {
  for (const r of baseline.filter(r => r.id === "operator-news-3555" || r.startKr < 20000 || r.category === "carnival-first-clear")) {
    if (r.category === "research" || r.category === "exam" || r.category === "exam-first-clear" || r.category === "masters") continue;
    assert.deepEqual(applied.find(i => i.id === r.id), r);
  }
  assert.ok(giftIncomes().length > 0);
});

test("챔미는 현재 시트 선택값으로 고정하지 않고 인상 전후 24개 순위 값을 그대로 쓴다", () => {
  for (const table of ["before", "after"] as const) for (const league of ["grade", "open"] as const)
    for (const [index, result] of (["A1", "A2", "A3", "B1", "B2", "B3"] as CmResult[]).entries()) {
      assert.deepEqual(sheetCmReward(league, result, table), SHEET_REWARDS.cm[table][index + (league === "open" ? 6 : 0)]);
    }
  assert.equal(sheetCmReward("grade", "A1", "before").free, 2500);
  assert.equal(sheetCmReward("grade", "A1", "after").free, 3000);
  for (const table of ["before", "after"] as const) for (let rank = 12; rank <= 15; rank++) assert.deepEqual(sheetLohReward(rank, table), SHEET_REWARDS.loh[table][15 - rank]);
});

test("시트의 대회 일정과 선택 보상을 연결하고 레전드는 회당 500주얼·무지개 1개·금 2개를 상대·미션별로 나눈다", () => {
  const first = SHEET_REWARDS.rows.find(r => r.category === "legend")!;
  const schedule = applySheetSchedule([{ id: "feed-legend", kind: "legend", name: "old", startKr: first.startKr - 1, endKr: first.startKr + 5, raceStartsKr: [first.startKr - 1, first.startKr + 2] }]);
  assert.equal(schedule.length, 57);
  assert.equal(schedule.filter(s => s.id === "feed-legend").length, 1);
  const incomes = competitionIncomes(schedule, { ...EMPTY_COMPETITION, legendRace: true, cmResult: "A1", lohRank: 15 });
  const legends = incomes.filter(r => r.source === "legend");
  assert.equal(legends.length, 26 * 5);
  for (const edition of new Set(legends.map(r => r.id.split("#")[0]))) {
    const rows = legends.filter(r => r.id.split("#")[0] === edition);
    assert.deepEqual(rows.map(r => r.free), [250, 250, 0, 0, 0]);
    assert.equal(rows.reduce((a, r) => a + (r.rainbowShards ?? 0), 0), 1);
    assert.equal(rows.reduce((a, r) => a + (r.goldShards ?? 0), 0), 2);
  }
  // 1착 체크를 끄면 상대별 쥬얼은 빠지고 출주 미션 조각만 남는다
  const runOnly = competitionIncomes(schedule, EMPTY_COMPETITION);
  assert.equal(runOnly.length, 26 * 3);
  assert.ok(runOnly.every(r => r.source === "legend" && r.free === 0 && /#run(6|9|12)$/.test(r.id)));
  assert.equal(incomes.find(r => r.id === "sheet-cm-2")!.free, 2500);
  assert.equal(incomes.find(r => r.id === "sheet-loh-2")!.free, 3750);
  const duplicateMission = { id: "legend-mission", category: "missions/legendrace-limited", source: "limited" as const, name: "レジェンドレース", startKr: first.startKr - 1, endKr: first.startKr + 5, free: 0, trainTickets: 0, supportTickets: 0, rainbowShards: 1 };
  assert.ok(!applySheetRewards([...baseline, duplicateMission]).some(r => r.id === duplicateMission.id));
});

test("트레이닝 패스 총량은 시트 값이며 일일·로그인·월정액·경기장 수입을 유지한다", () => {
  for (const pass of ["standard", "premium"] as const) {
    const first = SHEET_REWARDS.trainingPass.datesKr[0];
    // 시트의 첫 패스 시작일 하나만 들어가는 30일
    const p = plan({ ...base, today: first - 1, target: first + 29, pass, monthly: true, teamClass: 6 });
    const expected = SHEET_REWARDS.trainingPass[pass];
    assert.equal(p.passFree, expected.free);
    assert.equal(p.passTrainTickets, expected.trainTickets);
    assert.equal(p.passSupportTickets, expected.supportTickets);
    assert.equal(p.earnedMaterials.rainbowShards, expected.rainbowShards);
    assert.equal(p.daily, 31 * 50); assert.equal(p.login, 440);
    assert.equal(p.monthlyFree, 31 * 50); assert.equal(p.monthlyPaid, 1000);
    assert.ok(p.teamTrials > 0);
    assert.equal(p.passPaid, pass === "premium" ? 350 : 0);
  }
});

test("시트 챔미 행은 보상일(종료일)이 같은 회차에 붙고, 시작일이 더 가까운 다른 회차를 가져가지 않는다", () => {
  const row = SHEET_REWARDS.rows.find(r => r.id === "sheet-cm-21")!;
  // 일본 2026-09-18 시작 MILE(종료일 = 시트 보상일)과 2026-09-29 시작 CLASSIC
  const mile = { id: "cm-48", kind: "cm" as const, name: "MILE", startKr: row.startKr - 6, endKr: row.startKr };
  const classic = { id: "cm-49", kind: "cm" as const, name: "CLASSIC", startKr: row.startKr + 5, endKr: row.startKr + 11 };
  const schedule = applySheetSchedule([mile, classic]).filter(s => s.startKr >= mile.startKr && s.startKr <= classic.endKr);
  assert.deepEqual(schedule.map(s => [s.id, s.sheetRewardId ?? null]), [["cm-48", "sheet-cm-21"], ["cm-49", null]]);
});

test("레전드 레이스는 상대가 열리는 날 쥬얼을, 출주 미션 조각은 하루 3회씩 달려 횟수를 채운 날 받는다", () => {
  const row = SHEET_REWARDS.rows.find(r => r.category === "legend")!;
  const start = row.startKr - 5;
  const [s] = applySheetSchedule([{ id: "feed-legend", kind: "legend", name: "old", startKr: start, endKr: start + 6, raceStartsKr: [start, start + 3] }]).filter(s => s.id === "feed-legend");
  const rows = competitionIncomes([s], { ...EMPTY_COMPETITION, legendRace: true });
  assert.deepEqual(rows.map(r => [r.id.split("#")[1], r.startKr - start, r.free, r.goldShards ?? 0, r.rainbowShards ?? 0]), [
    ["1", 0, 250, 0, 0], ["2", 3, 250, 0, 0], ["run6", 1, 0, 1, 0], ["run9", 2, 0, 1, 0], ["run12", 3, 0, 0, 1],
  ]);
  // 피드 일정이 없는 시트 개최도 마지막 날에서 거꾸로 상대 2명을 3일 간격으로 연다
  const sheetOnly = applySheetSchedule([]).find(x => x.sheetRewardId === row.id)!;
  assert.deepEqual(sheetOnly.raceStartsKr, [row.startKr - 5, row.startKr - 2]);
});
