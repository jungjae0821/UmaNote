// 서포트 카드 성능 비교: 카드 한 장이 자기 특기 트레이닝에서 절호조로 우정 트레이닝을 했을 때 오르는 능력치.
// 화면(브라우저)과 테스트가 함께 쓰므로 서버 전용 모듈을 들이지 않는다.
import type { TrainingLevel } from "./trainingValues.ts";

export type StatType = "speed" | "stamina" | "power" | "guts" | "intelligence";
export const STAT_TYPES: StatType[] = ["speed", "stamina", "power", "guts", "intelligence"];

/** support_effects ID */
export const EFFECT = {
  friendship: 1,
  motivation: 2,
  speedBonus: 3,
  staminaBonus: 4,
  powerBonus: 5,
  gutsBonus: 6,
  wisdomBonus: 7,
  training: 8,
  specialty: 19,
  skillPtBonus: 30,
  allStatBonus: 41,
} as const;

/** 계산과 표에 쓰는 효과 */
export const USED_EFFECTS: number[] = Object.values(EFFECT);

/** 효과 계산 방식. mult는 고유 효과가 따로 곱해진다 (우정 보너스) */
const MULT_EFFECTS = new Set<number>([EFFECT.friendship]);

/** 돌파 0~4의 레벨. R 20~40 · SR 25~45 · SSR 30~50 */
export function limitBreakLevels(rarity: number): number[] {
  const top = rarity === 3 ? 50 : rarity === 2 ? 45 : 40;
  return [top - 20, top - 15, top - 10, top - 5, top];
}

/**
 * 원본 효과 줄([효과 ID, Lv1·5·10·…·50 값])을 Lv0~50 값으로 편다. -1은 정해진 값이 없는 칸이라 앞뒤 값 사이를 직선으로 잇고 버림한다.
 * GameTora 서포트 카드 화면과 같은 방식이다 (처음 값이 나오기 전 레벨은 0, Lv1과 Lv5 사이는 Lv1부터 4칸으로 나눈다).
 */
export function effectByLevel(row: number[]): number[] {
  const out: (number | undefined)[] = Array(51);
  const v = row.slice(1);
  let started = false;
  let prev = -1;
  let prevIdx = -1;
  for (let e = 0; e < v.length; e++) {
    if (v[e] === -1 && !started) {
      for (let lv = 5 * e; lv < (e + 1) * 5 - 1; lv++) out[lv] = 0;
      continue;
    }
    if (v[e] !== -1 && !started) {
      started = true;
      out[5 * e] = v[e];
      prev = v[e];
      prevIdx = e;
      continue;
    }
    if (v[e] === -1) continue;
    const step = prevIdx === 0 ? (v[e] - prev) / (5 * e - 5 * prevIdx - 1) : (v[e] - prev) / (5 * e - 5 * prevIdx);
    let acc = prev;
    for (let lv = 5 * prevIdx + 1; lv < 5 * e; lv++) {
      if (lv === 1) {
        out[1] = prev;
        lv = 2;
      }
      acc += step;
      out[lv] = Math.floor(Number(acc.toFixed(10)));
    }
    out[5 * e] = v[e];
    prev = v[e];
    prevIdx = e;
  }
  let last = 0;
  return Array.from(out, (x) => {
    if (x === undefined) return last;
    last = x;
    return x;
  });
}

export type UniqueEffect = { type: number; value: number; value_1?: number; value_2?: number; value_3?: number; value_4?: number };

/** 우정도가 value 이상일 때 value_1 효과 +value_2 (있으면 value_3 효과 +value_4) */
const BOND_UNIQUE = 101;
/** 우정도가 value 이상이고 특기 트레이닝이 아닐 때만. 특기 트레이닝을 계산하므로 늘 빠진다 */
const OFF_SPECIALTY_UNIQUE = 102;

/**
 * 고유 효과를 계산에 쓸 것과 못 쓸 것으로 나눈다.
 * 우정도 조건(101)은 우정 트레이닝을 가정하므로 채운 것으로 보고 풀어 넣는다(조건이 우정도 100인 카드도 넣는다).
 * 그 밖에 support_effects에 없는 조건부 효과는 conditional로 알린다.
 */
export function splitUnique(effects: UniqueEffect[], known: Set<number>): { effects: UniqueEffect[]; conditional: boolean } {
  const out: UniqueEffect[] = [];
  let conditional = false;
  for (const e of effects) {
    if (known.has(e.type)) out.push({ type: e.type, value: e.value });
    else if (e.type === BOND_UNIQUE) {
      if (e.value_1 !== undefined && e.value_2 !== undefined) out.push({ type: e.value_1, value: e.value_2 });
      if (e.value_3 !== undefined && e.value_4 !== undefined) out.push({ type: e.value_3, value: e.value_4 });
    } else if (e.type !== OFF_SPECIALTY_UNIQUE) conditional = true;
  }
  return { effects: out, conditional };
}

/** 그 레벨의 효과 값 (효과 ID → 값). 고유 효과는 해금 레벨부터 더한다. 우정 보너스는 (1+a)(1+b)−1로 합친다 */
export function effectsAtLevel(rows: number[][], level: number, unique?: { level: number; effects: UniqueEffect[] } | null): Record<number, number> {
  const out: Record<number, number> = {};
  for (const row of rows) out[row[0]] = effectByLevel(row)[level] ?? 0;
  if (unique && unique.level <= level) {
    for (const u of unique.effects) {
      const base = out[u.type] ?? 0;
      out[u.type] = MULT_EFFECTS.has(u.type) ? base * (u.value / 100) + base + u.value : base + u.value;
    }
  }
  return out;
}

const STAT_BONUS = [EFFECT.speedBonus, EFFECT.staminaBonus, EFFECT.powerBonus, EFFECT.gutsBonus, EFFECT.wisdomBonus];
/** 절호조 의욕 보정 */
const MOOD_GREAT = 0.2;
/** 함께 트레이닝한 서포트 카드 한 장당 +5% */
const PER_CARD = 0.05;

export type Gain = {
  /** 스피드·스태미나·파워·근성·지능 */
  stats: number[];
  skillPt: number;
  /** 능력치 합 (스킬 Pt 제외) */
  total: number;
};

/**
 * 카드 한 장만 특기 트레이닝에 있고, 절호조이고, 우정 트레이닝이 일어났을 때의 상승량.
 * (기본값 + 스탯 보너스) × (1 + 트레이닝 효과) × (1 + 0.2 × (1 + 컨디션 효과)) × (1 + 우정 보너스) × 1.05, 능력치마다 버림.
 * 기본값이 0인 능력치는 보너스가 있어도 오르지 않는다. 육성 우마무스메 성장률과 시나리오 고유 보너스는 넣지 않는다.
 */
export function friendshipGain(effects: Record<number, number>, row: number[]): Gain {
  const e = (id: number) => effects[id] ?? 0;
  const mult = (1 + e(EFFECT.training) / 100) * (1 + MOOD_GREAT * (1 + e(EFFECT.motivation) / 100)) * (1 + e(EFFECT.friendship) / 100) * (1 + PER_CARD);
  const apply = (base: number, bonus: number) => (base > 0 ? Math.floor(Number(((base + bonus) * mult).toFixed(10))) : 0);
  const stats = STAT_BONUS.map((id, i) => apply(row[i], e(id) + e(EFFECT.allStatBonus)));
  const skillPt = apply(row[5], e(EFFECT.skillPtBonus));
  return { stats, skillPt, total: stats.reduce((a, b) => a + b, 0) };
}

/** 트레이닝 Lv(1~5)의 그 타입 시설 줄 */
export function facilityRow(values: TrainingLevel[], level: number, type: StatType): number[] {
  return values[Math.min(Math.max(level, 1), values.length) - 1][STAT_TYPES.indexOf(type)];
}
