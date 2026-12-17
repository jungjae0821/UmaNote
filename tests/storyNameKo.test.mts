import assert from "node:assert/strict";
import { test } from "node:test";
import { storyNameKo } from "../lib/storyNameKo.ts";

test("한국어가 없는 스토리 이벤트 제목을 보상 시트, 나무위키 순으로 채운다", () => {
  // gametora는 번역이 없을 때 한국어 칸에 일본어를 넣어 두기도 한다
  const act0 = "Act 0：脚光、届けトラピーズ！";
  assert.equal(storyNameKo({ id: 1048, name_ko: act0, name_ja: act0 }), "Act 0 : 각광, 닿아라 트래피즈!");
  assert.equal(storyNameKo({ id: 1049, name_ko: "実録！！黄金聖夜24時", name_ja: "実録！！黄金聖夜24時" }), "실록!! 황금성야 24시");
  assert.equal(storyNameKo({ id: 1053, name_ja: "紅蓮の咆哮　白焔の爛華" }), "홍련의 포효 백염의 난화");
  assert.equal(storyNameKo({ id: 1056, name_ja: "ゆけゆけ、きらぼし調査隊！" }), "가자 가자, 반짝별 조사대!");
});

test("공식 한국어가 있으면 그것을, 번역이 아무 데도 없으면 원문을 쓴다", () => {
  assert.equal(storyNameKo({ id: 1047, name_ko: "말・마음・울려라", name_ja: "ことば・こころ・ひびけ" }), "말・마음・울려라");
  assert.equal(storyNameKo({ id: 1057, name_ja: "Banquet of Shadows" }), "Banquet of Shadows");
  assert.equal(storyNameKo({ id: 9999, name_ja: "未知のイベント" }), "未知のイベント");
});
