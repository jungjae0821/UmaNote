// 도감 스킬 검색: 카드별 스킬을 스킬 이름 → 가진 카드로 뒤집고, 이름 일부로 찾는다.

/** 카드 주소와 같은 키. 육성 t<ID>, 서포트 s<ID> */
export type CardKey = `${"t" | "s"}${number}`;

/** /api/skills가 주는 한 줄. 이름이 같은 스킬(★ 단계, 계승용 등)은 하나로 묶는다 */
export type SkillEntry = {
  name: string;
  iconId: number;
  /** 1 일반 · 2 레어(금색) · 3 이상 고유 */
  rarity: number;
  /** 한국어 이름이 없어 일본어 원문이다 */
  untranslated?: boolean;
  /** 가진 카드와 얻는 방법("고유", "각성 Lv3", "힌트" 등) */
  cards: Record<CardKey, string[]>;
};

type SkillInfo = { name: string; iconId: number; rarity: number; untranslated: boolean };

/** 카드가 주는 스킬 ID와 얻는 방법을 이름별로 모은다 */
export function buildSkillIndex(skills: Map<number, SkillInfo>, owned: Iterable<{ card: CardKey; skill: number; how: string }>): SkillEntry[] {
  const byName = new Map<string, SkillEntry>();
  for (const { card, skill, how } of owned) {
    const s = skills.get(skill);
    if (!s) continue;
    let e = byName.get(s.name);
    if (!e) byName.set(s.name, (e = { name: s.name, iconId: s.iconId, rarity: s.rarity, cards: {} }));
    if (s.rarity > e.rarity) {
      e.rarity = s.rarity;
      e.iconId = s.iconId;
    }
    if (s.untranslated) e.untranslated = true;
    const hows = (e.cards[card] ??= []);
    if (!hows.includes(how)) hows.push(how);
  }
  return [...byName.values()];
}

const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s·・\-!]/g, "");

/** 이름 일부로 찾는다. 똑같은 이름 → 앞에서 맞는 이름 → 중간에 맞는 이름 순, 같으면 가진 카드가 많은 것부터 */
export function searchSkills(list: SkillEntry[], query: string, limit = 30): SkillEntry[] {
  const q = norm(query);
  if (!q) return [];
  return list
    .flatMap((e) => {
      const n = norm(e.name);
      const at = n.indexOf(q);
      return at < 0 ? [] : [{ e, score: n === q ? 0 : at === 0 ? 1 : 2, count: Object.keys(e.cards).length }];
    })
    .sort((a, b) => a.score - b.score || b.count - a.count || a.e.name.localeCompare(b.e.name, "ko"))
    .slice(0, limit)
    .map((x) => x.e);
}
