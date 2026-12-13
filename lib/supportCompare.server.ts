// 서포트 비교 화면용 데이터: 카드마다 돌파 0~4 레벨의 효과 값과 시나리오별 훈련 수치·한국서버 시작 시각.
import "server-only";
import { unstable_cache } from "next/cache";
import { dayFromTimestamp, noonTimestamp, SERVER_GAP_DAYS } from "./dates";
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
import { TRAINING_SCENARIOS, type TrainingLevel } from "./trainingValues";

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

type RawScenario = {
  id: number;
  order?: number;
  name_ko?: string;
  name_ja?: string;
  url_name?: string;
  start_ko?: number;
  start_ja?: number;
};

export type CompareScenario = {
  key: string;
  name: string;
  /** 한국서버 시작 시각(유닉스 초). 한국 일정이 없으면 일본서버 +476일(미래시와 같은 방식). 모르면 null */
  startTs: number | null;
  values: TrainingLevel[];
};

/** 시나리오 페이지(__NEXT_DATA__)의 기본 훈련 수치 표. 변형(UAF 스피어·파이트·프리 등)마다 Lv1~5 */
async function pageTrainingValues(urlName: string, id: number): Promise<Record<string, TrainingLevel[]>> {
  const res = await fetch(`https://gametora.com/umamusume/${urlName}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`gametora ${urlName} ${res.status}`);
  const html = await res.text();
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) throw new Error(`gametora ${urlName} __NEXT_DATA__ 없음`);
  const embed = JSON.parse(json)?.props?.pageProps?.embedData ?? {};
  const table = embed[`["trainingvalues",{"scenario":"${id}"}]`] as Record<string, TrainingLevel[]> | undefined;
  const out: Record<string, TrainingLevel[]> = {};
  // 일부 시나리오는 전용 트레이닝 표(Lv 1개)가 같이 있어서 Lv1~5가 다 있는 표만 쓴다
  for (const [variant, levels] of Object.entries(table ?? {})) if (Array.isArray(levels) && levels.length === 5) out[variant] = levels;
  return out;
}

/**
 * 비교에 쓰는 시나리오 목록. 확인해 둔 표(TRAINING_SCENARIOS)가 있으면 그걸 쓰고,
 * gametora에 새로 올라온 시나리오는 시나리오 페이지에서 훈련 수치를 받아 덧붙인다.
 * 일본서버 카드·배너와 같은 태그로 0시·6시·12시·18시에 새로 받는다
 */
export const getCompareScenarios = unstable_cache(
  async (): Promise<CompareScenario[]> => {
    const known = TRAINING_SCENARIOS.map((t) => ({ key: t.key, name: t.name, scenarioId: t.scenarioId, values: t.values }));
    let raw: RawScenario[];
    try {
      raw = await fetch(await dataUrl("scenarios"), { cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error(`scenarios ${r.status}`);
        return r.json() as Promise<RawScenario[]>;
      });
    } catch (err) {
      logFailure("gametora 시나리오", err);
      return known.map(({ scenarioId: _, ...t }) => ({ ...t, startTs: null }));
    }
    const byId = new Map(raw.map((s) => [s.id, s]));
    const added: typeof known = [];
    for (const s of [...raw].sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id))) {
      if (known.some((t) => t.scenarioId === s.id) || !s.url_name) continue;
      try {
        const tables = Object.entries(await pageTrainingValues(s.url_name, s.id));
        const name = s.name_ko || s.name_ja || String(s.id);
        for (const [variant, values] of tables)
          added.push({
            key: tables.length === 1 ? String(s.id) : `${s.id}-${variant}`,
            name: tables.length === 1 ? name : `${name} ${variant}`,
            scenarioId: s.id,
            values,
          });
      } catch (err) {
        logFailure(`gametora 시나리오 ${s.url_name} 훈련 수치`, err);
      }
    }
    return [...known, ...added].map(({ scenarioId, ...t }) => {
      const s = byId.get(scenarioId);
      const startTs = s?.start_ko ?? (s?.start_ja ? noonTimestamp(dayFromTimestamp(s.start_ja) + SERVER_GAP_DAYS) : null);
      return { ...t, startTs };
    });
  },
  ["support-compare-scenarios-v1"],
  { revalidate: 21_600, tags: [JP_GACHA_TAG] },
);
