import assert from "node:assert/strict";
import { test } from "node:test";
import { applyG1Schedule, g1KrDay, g1NoticeIncomes } from "../lib/g1Campaign.ts";
import { applySheetRewards } from "../lib/sheetRewards.ts";
import { SERVER_GAP_DAYS } from "../lib/dates.ts";
import type { Income } from "../lib/jewelPlan.ts";

const day = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
const mission = (id: string, name: string, startJp: number): Income => ({
  id, source: "limited", category: "missions/limited", name, startJp, endJp: startJp + 7,
  startKr: startJp + SERVER_GAP_DAYS, endKr: startJp + 7 + SERVER_GAP_DAYS, free: 150, trainTickets: 0, supportTickets: 0,
});
const notice = {
  announce_id: 3570, title: "秋のGⅠキャンペーン第3弾 開催！", post_at: Date.UTC(2026, 10, 30, 3) / 1000,
  message: "開催期間<br>【チャンピオンズカップ応援の期間限定ミッション】<br>11/30 12:00 ～ 12/7 4:59<br>"
    + "【有馬記念応援の期間限定ミッション】<br>12/21 5:00 ～ 12/28 4:59<br>"
    + "【東京大賞典応援の期間限定ミッション】<br>12/23 5:00 ～ 12/30 4:59<br>"
    + "【有馬記念応援の期間限定ミッションで獲得できるピース】<br>[陸離の編纂者]クロノジェネシスのピース",
};

test("GⅠ 기념 미션은 일본 날짜의 1년 뒤 같은 월·일로 옮긴다", () => {
  assert.equal(g1KrDay(day(2026, 9, 21)), day(2027, 9, 21));
  assert.equal(g1KrDay(day(2027, 3, 1)), day(2028, 3, 1));
  const [row] = applyG1Schedule([mission("mission-1", "秋のGⅠ記念ミッション 第1弾 スプリンターズS", day(2026, 9, 21))]);
  assert.equal(row.startKr, day(2027, 9, 21));
  assert.equal(row.startJp, day(2026, 9, 21));
});

test("일본 GⅠ 캠페인 공지에서 경기별 미션 일정을 읽고, 실제 미션 자료가 있는 날은 뺀다", () => {
  const rows = g1NoticeIncomes([notice]);
  assert.deepEqual(rows.map(r => r.startJp), [day(2026, 11, 30), day(2026, 12, 21), day(2026, 12, 23)]);
  assert.equal(rows[0].name, "秋のGⅠキャンペーン第3弾 チャンピオンズカップ");
  const merged = applyG1Schedule([mission("mission-2", "秋のGⅠ記念ミッション 第3弾 チャンピオンズC", day(2026, 11, 30)), ...rows]);
  assert.equal(merged.length, 3);
  assert.ok(merged.some(r => r.id === "mission-2"));
});

test("시트보다 뒤의 일본 GⅠ 미션은 한국 1년 뒤 날짜에 시트 최신 보상으로 들어간다", () => {
  const rows = applySheetRewards([...g1NoticeIncomes([notice]), mission("mission-3", "秋のGⅠ記念ミッション 第2弾 ジャパンカップ", day(2026, 11, 23))])
    .filter(r => r.category === "g1" && r.startKr >= day(2027, 7, 1));
  assert.deepEqual(rows.map(r => r.startKr), [day(2027, 11, 23), day(2027, 11, 30), day(2027, 12, 21), day(2027, 12, 23)]);
  assert.ok(rows.every(r => r.free === 150));
});
