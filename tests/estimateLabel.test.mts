import assert from "node:assert/strict";
import test from "node:test";
import { SERVER_GAP_DAYS, showEstimate } from "../lib/dates.ts";

const kr = (jp: string) => Date.parse(`${jp}T00:00:00Z`) / 86_400_000 + SERVER_GAP_DAYS;

test("날짜 예상 딱지는 데어링 택트 픽업까지 떼고 크리스마스 픽업부터 붙인다", () => {
  assert.equal(showEstimate(true, kr("2026-11-16")), false); // 데어링 택트
  assert.equal(showEstimate(true, kr("2026-11-22")), false); // 리그 오브 히어로즈 17회
  assert.equal(showEstimate(true, kr("2026-11-30")), true); // 크리스마스 픽업, 스토리 이벤트, 마스터즈 챌린지 10회
  assert.equal(showEstimate(true, kr("2026-12-06")), true); // 레전드 레이스
  assert.equal(showEstimate(false, kr("2026-12-06")), false); // 한국 일정이 확인된 것
});
