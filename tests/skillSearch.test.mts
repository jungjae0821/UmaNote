import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSkillIndex, searchSkills } from "../lib/skillSearch.ts";

const info = (name: string, rarity = 1, iconId = rarity) => ({ name, rarity, iconId, untranslated: false });
const skills = new Map([
  [1, info("코너 회복○")],
  [2, info("원호의 마에스트로", 2)],
  [3, info("코너 달인")],
  [4, info("승리의 고동", 1)],
  [5, info("승리의 고동", 5)],
  [6, info("진화한 코너", 2)],
]);

test("buildSkillIndex는 스킬마다 가진 카드와 얻는 방법을 모은다", () => {
  const index = buildSkillIndex(skills, [
    { card: "t1", skill: 1, how: "초기" },
    { card: "t1", skill: 1, how: "이벤트" },
    { card: "t1", skill: 1, how: "이벤트" },
    { card: "s1", skill: 1, how: "힌트" },
    { card: "t1", skill: 999, how: "초기" },
  ]);
  assert.equal(index.length, 1);
  assert.deepEqual(index[0].cards, { t1: ["초기", "이벤트"], s1: ["힌트"] });
});

test("이름이 같은 스킬은 등급이 높은 쪽으로 묶는다", () => {
  const index = buildSkillIndex(skills, [
    { card: "t1", skill: 4, how: "고유" },
    { card: "t1", skill: 5, how: "고유" },
    { card: "t2", skill: 6, how: "진화" },
  ]);
  assert.deepEqual(index.map((e) => [e.name, e.rarity]), [["승리의 고동", 5], ["진화한 코너", 2]]);
  assert.deepEqual(index[0].cards, { t1: ["고유"] });
});

test("searchSkills는 띄어쓰기를 무시하고 앞에서 맞는 이름을 먼저 준다", () => {
  const index = buildSkillIndex(skills, [
    { card: "t1", skill: 6, how: "진화" },
    { card: "t1", skill: 1, how: "초기" },
    { card: "t1", skill: 3, how: "초기" },
    { card: "t2", skill: 3, how: "초기" },
  ]);
  assert.deepEqual(searchSkills(index, "코너").map((e) => e.name), ["코너 달인", "코너 회복○", "진화한 코너"]);
  assert.deepEqual(searchSkills(index, "코너회복").map((e) => e.name), ["코너 회복○"]);
  assert.deepEqual(searchSkills(index, " "), []);
});
