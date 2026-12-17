import assert from "node:assert/strict";
import { test } from "node:test";
import { namuCardTitle, namuSkill, voiceNameKo } from "../lib/namuKo.ts";

test("gametora에 한국어가 없는 최신 카드 제목·스킬·성우 이름을 채운다", () => {
  assert.equal(namuCardTitle("에어 메사이어", "t", "[ソアー・ウィズ・ドリームズ]", "2026-11-30"), "소어 위드 드림즈");
  assert.equal(namuCardTitle("빌리브", "SSR", "[あたたかな影を並べて]", "2026-11-30"), "따스한 그림자를 나란히");
  assert.equal(namuSkill("最適解")?.[0], "최적해");
  assert.equal(voiceNameKo("根本京里"), "네모토 미야리");
  assert.equal(voiceNameKo("未知"), undefined);
});
