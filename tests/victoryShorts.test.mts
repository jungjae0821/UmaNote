import { test } from "node:test";
import assert from "node:assert/strict";
import { matchVictoryShorts, type OutfitCard } from "../lib/victoryShorts.ts";

const cards: OutfitCard[] = [
  { card_id: 100101, name_en: "Special Week", title: "Special Dreamer", title_en_gl: "[Special Dreamer]" },
  { card_id: 100102, name_en: "Special Week", title: "Hopping ♪ Vitamin Heart", title_en_gl: "[Hopp'n♪Happy Heart]", version: "summer" },
  { card_id: 100103, name_en: "Special Week", title: "Supreme Commander of the Rising Sun", title_en_gl: "[Ruler of Japan]", version: "commander" },
  { card_id: 101802, name_en: "Air Groove", title: "Quercus Civilis", version: "wedding" },
  { card_id: 101803, name_en: "Air Groove", title: "Eternal Hekateia", version: "halloween" },
];
const vp = (id: string, label: string) => ({ id, title: `${label} Victory Pose & Special Move Animation #umamusume` });

test("글로벌판 의상명·의상 종류로 이격 카드를 찾는다", () => {
  const got = matchVictoryShorts([vp("a", "Special Week Hopp'n Happy Heart"), vp("b", "Special Week Commander"), vp("c", "Air Groove Quercus Civilis")], cards);
  assert.deepEqual(got, { 100102: "a", 100103: "b", 101802: "c" });
});

test("원본 의상·승리 포즈가 아닌 쇼츠·맞지 않는 의상명은 건너뛴다", () => {
  const got = matchVictoryShorts(
    [vp("a", "Special Week"), { id: "b", title: "Daring Tact VS Win Marilyn | Uma Musume" }, vp("c", "Air Groove Eternal Hecateia")],
    cards,
  );
  assert.deepEqual(got, {});
});
