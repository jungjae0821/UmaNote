// 서포트 비교 화면용 데이터: 카드마다 돌파 0~4 레벨의 효과 값과 시나리오 한국서버 출시일.
import "server-only";
import { unstable_cache } from "next/cache";
import { dayFromTimestamp } from "./dates";
import { logFailure } from "./fetchJson";
import { dataUrl, load, type SupportType } from "./gametora";
import { JP_GACHA_TAG } from "./jpGacha.server";
import {
  effectsAtLevel,
  limitBreakLevels,
  splitUnique,
  STAT_TYPES,
  USED_EFFECTS,
  type UniqueEffect,
} from "./supportCompare";

type RawSupportCard = {
  support_id: number;
  rarity: number;
  type: SupportType;
  effects: number[][];
  unique?: { level: number; effects: UniqueEffect[] };
};

type RawEffect = { id: number };

export type CompareCard = {
  id: number;
  rarity: number;
  /** 능력치 5타입과 친구·그룹 */
  type: SupportType;
  /** 돌파 0~4의 효과 값 (효과 ID → 값). 0인 효과는 뺀다 */
  lb: Record<number, number>[];
  /** 조건이 붙은 고유 효과가 있어 계산에 넣지 못했다 */
  conditional: boolean;
};

/** 비교에 넣는 타입: 능력치 5타입과 친구·그룹 카드 */
const COMPARE_TYPES: SupportType[] = [...STAT_TYPES, "friend", "group"];

export const getCompareCards = unstable_cache(
  async (): Promise<CompareCard[]> => {
    try {
      const [raw, defs] = await Promise.all([
        fetch(await dataUrl("support-cards"), { cache: "no-store" }).then(
          (r) => {
            if (!r.ok) throw new Error(`support-cards ${r.status}`);
            return r.json() as Promise<RawSupportCard[]>;
          },
        ),
        load<RawEffect[]>("support_effects"),
      ]);
      const known = new Set(defs.map((d) => d.id));
      return raw
        .filter((s) => COMPARE_TYPES.includes(s.type))
        .map((s) => {
          const split = splitUnique(s.unique?.effects ?? [], known);
          const unique = s.unique
            ? { level: s.unique.level, effects: split.effects }
            : null;
          return {
            id: s.support_id,
            rarity: s.rarity,
            type: s.type,
            lb: limitBreakLevels(s.rarity).map((level) => {
              const all = effectsAtLevel(s.effects, level, unique);
              const kept: Record<number, number> = {};
              for (const id of USED_EFFECTS)
                if (all[id]) kept[id] = Math.round(all[id] * 100) / 100;
              return kept;
            }),
            conditional: split.conditional,
          };
        });
    } catch (err) {
      logFailure("gametora 서포트 비교", err);
      return [];
    }
  },
  ["support-compare-v3"],
  // 카드 목록(getCards)과 같은 태그로 비워, 일본서버 새 카드가 목록에 들어올 때 비교 수치도 함께 들어오게 한다
  { revalidate: 21_600, tags: [JP_GACHA_TAG] },
);

type RawScenario = { id: number; start_ko?: number };

/** 시나리오 ID → 한국서버 시작일(일 번호). 아직이면 없음 */
export async function getScenarioStartsKr(): Promise<Record<number, number>> {
  try {
    const raw = await load<RawScenario[]>("scenarios");
    const out: Record<number, number> = {};
    for (const s of raw)
      if (s.start_ko) out[s.id] = dayFromTimestamp(s.start_ko);
    return out;
  } catch (err) {
    logFailure("gametora 시나리오", err);
    return {};
  }
}
