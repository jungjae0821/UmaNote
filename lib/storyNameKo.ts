// 한국서버 미출시 스토리 이벤트 제목을 gametora 한국어 → 보상 시트 → 나무위키 → 일본어 원문 순으로 고른다
import sheet from "./data/sheetRewards.json" with { type: "json" };
import { fixKo } from "./koName.ts";
import { namuStoryName, realKo } from "./namuKo.ts";

// 시트에는 "스토리 이벤트 「제목」" 또는 "「스토리 이벤트 39」 - 제목"으로 적혀 있고, edition + 1000이 gametora 이벤트 번호다
const sheetNames = new Map(
  (sheet.rows as { category: string; name: string; edition?: number }[]).flatMap((r): [number, string][] => {
    if (r.category !== "story" || !r.edition) return [];
    const title = /^스토리 이벤트 「(.+)」$/.exec(r.name)?.[1] ?? /^「스토리 이벤트 \d+」 - (.+)$/.exec(r.name)?.[1];
    return title ? [[1000 + r.edition, title.replace(/\s+/g, " ").trim()]] : [];
  }),
);

export function storyNameKo(e: { id: number; name_ko?: string; name_ja?: string }): string | undefined {
  return fixKo(realKo(e.name_ko, e.name_ja)) || sheetNames.get(e.id) || namuStoryName(e.id) || e.name_ja;
}
