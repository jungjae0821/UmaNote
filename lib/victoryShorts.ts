// 승리 포즈 쇼츠 제목("<영문 이름> <의상명> Victory Pose & Special Move Animation")을 이격 카드에 짝짓는다.
// 의상명은 글로벌판 이름(title_en_gl), 번역 이름(title), 의상 종류(version: summer·christmas 등) 중 하나로 적힌다.

/** gametora character-cards 항목 가운데 짝짓기에 쓰는 필드 */
export type OutfitCard = { card_id: number; name_en?: string; title?: string; title_en_gl?: string; version?: string };

const VICTORY_POSE = /\s*Victory Pose & Special Move Animation.*$/i;

/** 비교용으로 악센트·기호·공백을 지우고 소문자로 */
const norm = (s: string | undefined) =>
  (s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/[^a-z0-9σ]/g, "");

/**
 * 쇼츠 목록에서 이격 카드 ID → YouTube ID를 찾는다. 승리 포즈 쇼츠가 아니거나,
 * 의상명이 어느 이격과도 맞지 않거나, 두 의상과 똑같이 맞으면 건너뛴다.
 */
export function matchVictoryShorts(shorts: { id: string; title: string }[], cards: OutfitCard[]): Record<number, string> {
  const alts = cards.filter((c) => c.card_id % 100 !== 1 && c.name_en);
  const out: Record<number, string> = {};
  for (const s of shorts) {
    if (!VICTORY_POSE.test(s.title)) continue;
    const label = norm(s.title.replace(VICTORY_POSE, ""));
    const scored = alts
      .filter((c) => label.startsWith(norm(c.name_en)))
      .map((c) => {
        const rest = label.slice(norm(c.name_en).length);
        const keys = [c.title_en_gl, c.title, c.version].map(norm).filter(Boolean);
        const score = !rest ? 0 : keys.some((k) => k === rest) ? 2 : keys.some((k) => k.includes(rest) || rest.includes(k)) ? 1 : 0;
        return { c, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    if (scored.length === 0 || (scored.length > 1 && scored[0].score === scored[1].score)) continue;
    out[scored[0].c.card_id] ??= s.id;
  }
  return out;
}
