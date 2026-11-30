// 셀렉트 스텝업 가챠 계산. 브라우저에서도 쓰므로 스냅샷(JSON)은 읽지 않는다
import { draw, toTable, type Table } from "./gachaDraw.ts";
import type { PoolCard } from "./gachaPool";
import type { Lane } from "./gametora";

export type StepBonus = "mid" | "top" | "pick";

/** 셀렉트 스텝업에서 고르는 ★3·SSR 수 */
export const STEP_UP_PICKS = 10;

/**
 * 레어도별 제공 비율 (0.0001% 단위). 공지에는 비율이 없어서(게임 내 [ガチャ詳細]에만 있음)
 * 일반 가챠와 같은 ★3·SSR 3% / ★2·SR 18% / ★1·R 79%로 계산하고, 같은 레어도 안에서는 똑같이 나눈다
 */
export const STEP_RATES = { top: 30_000, mid: 180_000, low: 790_000 } as const;

/** 10번째 칸 특전 설명 */
export function bonusLabel(bonus: StepBonus, lane: Lane): string {
  if (bonus === "mid") return lane === "train" ? "★2 이상 1명 확정" : "SR 이상 1장 확정";
  if (bonus === "top") return lane === "train" ? "★3 1명 확정" : "SSR 1장 확정";
  return lane === "train" ? "고른 ★3 1명 확정" : "고른 SSR 1장 확정";
}

export type StepOdds = {
  /** 1–9번째 칸 */
  normal: Table;
  /** 10번째 칸, ★2·SR 이상 확정: ★1·R 몫을 ★2·SR에 나눠 준다 */
  midPlus: Table;
  /** 10번째 칸, ★3·SSR 확정: 고른 10종 중 하나 */
  top: Table;
};

/** chosen = 고른 ★3·SSR (이것만 최고 등급으로 나온다), mid = ★2·SR, low = ★1·R */
export function buildStepOdds(chosen: PoolCard[], mid: PoolCard[], low: PoolCard[]): StepOdds {
  const each = (total: number, n: number) => (n > 0 ? total / n : 0);
  const top = chosen.map((c) => ({ ...c, weight: each(STEP_RATES.top, chosen.length) }));
  const m = mid.map((c) => ({ ...c, weight: each(STEP_RATES.mid, mid.length) }));
  const l = low.map((c) => ({ ...c, weight: each(STEP_RATES.low, low.length) }));
  const all = [...top, ...m, ...l];
  const midTotal = STEP_RATES.mid + STEP_RATES.low;
  return {
    normal: toTable(all, (c) => c.weight),
    midPlus: toTable(all, (c) => (c.rarity === 1 ? 0 : c.rarity === 2 ? each(midTotal, m.length) : c.weight)),
    top: toTable(top, (c) => c.weight),
  };
}

/** 한 단계(10연)를 뽑는다. pick 단계의 10번째 칸은 target 그대로 */
export function pullStep(odds: StepOdds, bonus: StepBonus, target: PoolCard, rand: () => number = Math.random): PoolCard[] {
  const cards = Array.from({ length: 9 }, () => draw(odds.normal, rand()));
  const last = bonus === "pick" ? target : draw(bonus === "top" ? odds.top : odds.midPlus, rand());
  return [...cards, last];
}
