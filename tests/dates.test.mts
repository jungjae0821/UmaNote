import { test } from "node:test";
import assert from "node:assert/strict";
import { dayFromIso, dayFromTimestamp, dayFromYmd, DAY_MS, DAY_SEC, KST_OFFSET_SEC, kstDate, monthStart, todayKrIso } from "../lib/dates.ts";

test("단위 상수", () => {
  assert.equal(DAY_SEC, 86_400);
  assert.equal(DAY_MS, 86_400_000);
  assert.equal(KST_OFFSET_SEC, 32_400);
});

test("dayFromIso·dayFromYmd·monthStart는 같은 일 번호를 준다", () => {
  assert.equal(dayFromIso("2026-11-23"), dayFromYmd(2026, 11, 23));
  assert.equal(dayFromIso("1970-01-01"), 0);
  assert.equal(monthStart(2026, 13), dayFromYmd(2027, 1, 1));
  assert.ok(Number.isNaN(dayFromIso("undefined")));
});

test("kstDate는 한국 시각을 UTC 필드로 읽게 한다", () => {
  // 2026-12-21 14:59:59Z = 한국 23:59:59, 15:00Z = 한국 다음 날 0시
  const ts = Date.UTC(2026, 11, 21, 14, 59, 59) / 1000;
  assert.equal(kstDate(ts).getUTCDate(), 21);
  assert.equal(kstDate(ts + 1).getUTCDate(), 22);
  assert.equal(dayFromTimestamp(ts) + 1, dayFromTimestamp(ts + 1));
});

test("todayKrIso는 한국 날짜 문자열", () => {
  assert.equal(todayKrIso(Date.UTC(2026, 11, 21, 14, 59)), "2026-12-21");
  assert.equal(todayKrIso(Date.UTC(2026, 11, 21, 15, 0)), "2026-12-22");
});
