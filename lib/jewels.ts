import {
  CIRCLE_RANKS,
  EMPTY_COMPETITION,
  LOH_RANKS,
  SHOP_SOURCES,
  type CircleRank,
  type CmLeague,
  type CmResult,
  type CompetitionInput,
  type JewelPackBuys,
  type PassPlan,
  type ShopSource,
  type TeamClass,
} from "./calcOptions.ts";

import { accrue, accrueCircle, gameDay, gameDayStart, type Accrual, type CircleAccrual } from "./dailyReset.ts";
import { readStoredJson, writeStoredJson } from "./storage.ts";

const CM_RESULTS: CmResult[] = ["none", "out", "B3", "B2", "B1", "A3", "A2", "A1"];

// 보유 쥬얼은 사료계산기에서 입력하고 이 브라우저에 저장한다. 홈은 읽기만 한다.
// 시뮬레이터 기록(umanote:sim:v1)과 같은 "umanote:이름:버전" 규칙
export const JEWELS_KEY = "umanote:jewels:v1";

export type Jewels = { paid: number; free: number };
/** savedAt: 이 값을 입력한 시각(ms). 그 뒤 일일 초기화마다 데일리 쥬얼을 더해 보여준다 */
export type SavedJewels = Jewels & { savedAt: number };

export function readJewels(): SavedJewels | null {
  return readStoredJson(
    JEWELS_KEY,
    (raw) => {
      if (raw === null) return null;
      const v = raw as Partial<SavedJewels>;
      if (typeof v.paid !== "number" || typeof v.free !== "number") return null;
      const j = { paid: count(v.paid), free: count(v.free) };
      if (typeof v.savedAt === "number" && Number.isFinite(v.savedAt)) return { ...j, savedAt: v.savedAt };
      // 입력 시각이 없던 예전 저장값은 지금부터 센다
      return writeJewels(j);
    },
    null,
  );
}

export function writeJewels(j: Jewels, now = Date.now()): SavedJewels {
  const saved = { paid: j.paid, free: j.free, savedAt: now };
  // 저장소를 못 쓰면 이번 방문 동안만 남는다
  writeStoredJson(JEWELS_KEY, saved);
  return saved;
}

/** 저장한 쥬얼에 입력 이후 일일 초기화만큼의 데일리(월정액이면 일일 지급 포함)를 더한 지금 추정치. 데일리는 무료 쥬얼이다 */
export function currentJewels(j: SavedJewels, calc: { monthly: boolean; circleRank?: CircleRank }, now = Date.now()): Jewels & { accrual: Accrual; circle: CircleAccrual } {
  const accrual = accrue(j.savedAt, now, calc.monthly);
  // 입력한 뒤 매달 1일이 지났으면 그때 받은 서클 월간 보상도 더한다
  const circle = accrueCircle(j.savedAt, now, calc.circleRank);
  return { paid: j.paid, free: j.free + accrual.jewels + circle.jewels, accrual, circle };
}

/**
 * 지금까지 더한 데일리·서클 보상을 보유량에 확정한다. 월정액·서클 랭크를 바꾸거나 유료 쥬얼만 고칠 때,
 * 새 설정이 지난 날에 소급되지 않게 쓴다. 입력 시각을 어제 게임 날짜의 끝으로 두어 오늘 데일리는 앞으로 받을 몫으로 남기고,
 * 오늘이 1일이면 오늘 서클 보상은 넣지 않는다 (currentJewels가 다시 더한다)
 */
export function settleJewels(j: SavedJewels, calc: { monthly: boolean; circleRank?: CircleRank }, now = Date.now()): SavedJewels {
  const today = gameDay(now);
  if (gameDay(j.savedAt) >= today) return j;
  const savedAt = gameDayStart(today) - 1;
  const free = j.free + accrue(j.savedAt, now, calc.monthly).jewels + accrueCircle(j.savedAt, savedAt, calc.circleRank).jewels;
  return { paid: j.paid, free, savedAt };
}

// 쥬얼 외 사료계산기 입력값
export const CALC_KEY = "umanote:calc:v1";

export type CalcInput = CompetitionInput & {
  trainTickets: number;
  supportTickets: number;
  /** 지금 가진 무지개·금 결정 조각 */
  rainbowShards: number;
  goldShards: number;
  monthly: boolean;
  /** 하루 추가 쥬얼(데일리·월정액·이벤트 보상 제외). 쥬얼로 TP를 회복하면 음수 */
  trainingPerDay: number;
  pass: PassPlan;
  /** 매달 교환하는 상점 교환처 */
  shop: ShopSource[];
  /** 흑우팩 판매(ID)마다 살 횟수 */
  jewelPacks: JewelPackBuys;
  /** 뽑을 계획인 픽업들. 가챠 ID와 그 픽업에서 돌릴 횟수 */
  plans: PullPlan[];
};

export type PullPlan = { id: number; pulls: number };

/** 계획에 새로 넣는 픽업의 기본 횟수: 천장 */
export const DEFAULT_PLAN_PULLS = 200;

export const EMPTY_CALC: CalcInput = {
  ...EMPTY_COMPETITION,
  trainTickets: 0,
  supportTickets: 0,
  rainbowShards: 0,
  goldShards: 0,
  monthly: false,
  trainingPerDay: 0,
  pass: "none",
  shop: [],
  jewelPacks: {},
  plans: [],
};

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** 하루 추가 쥬얼 입력의 범위 (음수는 쥬얼로 TP를 회복하는 양) */
export const TRAINING_PER_DAY_MAX = 9_999;
const perDay = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-TRAINING_PER_DAY_MAX, Math.min(TRAINING_PER_DAY_MAX, Math.trunc(v))) : 0);

export function readCalc(): CalcInput {
  return readStoredJson(CALC_KEY, parseCalc, EMPTY_CALC);
}

function parseCalc(raw: unknown): CalcInput {
  if (raw === null) return EMPTY_CALC;
  const v = raw as Partial<CalcInput>;
  return {
    trainTickets: count(v.trainTickets),
    supportTickets: count(v.supportTickets),
    rainbowShards: count(v.rainbowShards),
    goldShards: count(v.goldShards),
    monthly: v.monthly === true,
    trainingPerDay: perDay(v.trainingPerDay),
    pass: v.pass === "standard" || v.pass === "premium" ? v.pass : "none",
    shop: Array.isArray(v.shop) ? SHOP_SOURCES.filter((s) => v.shop!.includes(s)) : [],
    jewelPacks: readPackBuys(v.jewelPacks),
    teamClass: (count(v.teamClass) <= 6 ? count(v.teamClass) : 0) as TeamClass,
    circleRank: CIRCLE_RANKS.some((r) => r.id === v.circleRank) ? (v.circleRank as CircleRank) : "",
    cmLeague: (v.cmLeague === "open" ? "open" : "grade") as CmLeague,
    cmResult: CM_RESULTS.includes(v.cmResult as CmResult) ? (v.cmResult as CmResult) : "none",
    lohRank: typeof v.lohRank === "number" && v.lohRank >= -1 && v.lohRank < LOH_RANKS.length ? Math.floor(v.lohRank) : -1,
    legendRace: v.legendRace === true,
    plans: readPlans(v),
  };
}

function readPackBuys(v: unknown): JewelPackBuys {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: JewelPackBuys = {};
  for (const [id, n] of Object.entries(v)) if (id.startsWith("jewel-pack-") && count(n) > 0) out[id] = Math.min(count(n), 99);
  return out;
}

function readPlans(v: Partial<CalcInput> & { targetId?: unknown }): PullPlan[] {
  if (Array.isArray(v.plans)) {
    const seen = new Set<number>();
    return v.plans.flatMap((x) => {
      const id = (x as Partial<PullPlan>)?.id;
      if (typeof id !== "number" || seen.has(id)) return [];
      seen.add(id);
      return [{ id, pulls: Math.min(count((x as Partial<PullPlan>).pulls), 9999) }];
    });
  }
  // 목표를 하나만 고르던 예전 저장값은 그 픽업을 천장까지 돌리는 계획으로 옮긴다
  return typeof v.targetId === "number" ? [{ id: v.targetId, pulls: DEFAULT_PLAN_PULLS }] : [];
}

export function writeCalc(c: CalcInput) {
  // 저장소를 못 쓰면 이번 방문 동안만 남는다
  writeStoredJson(CALC_KEY, c);
}

// 사료계산기가 마지막으로 계산한 결과. 홈의 "내 쥬얼"이 읽는다
export const SUMMARY_KEY = "umanote:calc-summary:v1";

export type CalcSummary = {
  targetName: string;
  /** 목표 픽업 시작일(일 번호) */
  targetDay: number;
  /** 그날까지 모이는 무료+유료 쥬얼 */
  jewels: number;
  pulls: number;
  /** 고른 픽업마다 시작일까지 모이는 쥬얼과 뽑기 횟수. 홈의 찜한 픽업이 읽는다 (예전 저장값에는 없음) */
  plans?: PlanSummary[];
};

export type PlanSummary = { id: number; jewels: number; pulls: number };

export function readSummary(): CalcSummary | null {
  return readStoredJson(SUMMARY_KEY, parseSummary, null);
}

function parseSummary(raw: unknown): CalcSummary | null {
  if (raw === null) return null;
  const v = raw as Partial<CalcSummary>;
  if (typeof v.targetName !== "string" || typeof v.targetDay !== "number" || typeof v.jewels !== "number" || typeof v.pulls !== "number") return null;
  const plans = Array.isArray(v.plans)
    ? v.plans.filter((p): p is PlanSummary => !!p && typeof p.id === "number" && typeof p.jewels === "number" && typeof p.pulls === "number")
    : undefined;
  return { targetName: v.targetName, targetDay: v.targetDay, jewels: v.jewels, pulls: v.pulls, plans };
}

export function writeSummary(s: CalcSummary | null) {
  // 저장소를 못 쓰면 홈 요약만 빠진다
  writeStoredJson(SUMMARY_KEY, s);
}
