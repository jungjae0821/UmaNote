import assert from "node:assert/strict";
import { test } from "node:test";
import { gametoraSkillArt, skillArt } from "../lib/art.ts";
import local from "../lib/data/localSkillIcons.json" with { type: "json" };

// 목록은 서버 갱신이 비울 수 있으니 특정 번호가 들어 있다고 가정하지 않는다
test("직접 둔 스킬 아이콘만 저장소 그림을 쓰고 나머지는 gametora 그림을 쓴다", () => {
  for (const id of local.icons as number[]) assert.equal(skillArt(id), `/images/skills/${id}.webp`);
  assert.equal(skillArt(20011), gametoraSkillArt(20011));
  assert.equal(gametoraSkillArt(20011), "https://gametora.com/images/umamusume/skill_icons/utx_ico_skill_20011.png");
});
