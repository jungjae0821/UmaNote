// 사료계산기의 계산 부분. 브라우저·서버 어디서든 쓰도록 외부 호출 없이 숫자만 다룬다.
// 날짜는 모두 한국서버 예상일(일 번호)이다.

import { dayOfMonth, DAY_SEC, KST_OFFSET_SEC, monthOf, monthStart } from "./dates.ts";
import { circleJewels, DAILY_MISSION_JEWELS, MONTHLY, SHOP_MONTHLY, type CircleRank, type JewelPackBuys, type JewelPackSale, type PassPlan, type ShopSource, type TeamClass } from "./calcOptions.ts";
import { LOGIN_BONUS, mondaysBetween, TEAM_TRIALS_WEEKLY } from "./jewelSources.ts";
import { addRewards, type Materials, type Rewards } from "./rewards.ts";
import { isEventReward } from "./rewardScope.ts";
import { SHEET_REWARDS } from "./sheetRewards.ts";
import { uniqueIncomes } from "./incomeIdentity.ts";

export { DAILY_MISSION_JEWELS, MONTHLY, SHOP_MONTHLY, SHOP_SOURCES, type JewelPackBuys, type JewelPackSale, type PassPlan, type ShopSource } from "./calcOptions.ts";

export const JEWELS_PER_PULL = 150;
export const CEILING = 200;


/**
 * 트레이닝 패스: 육성으로 모은 포인트(최종 120,000pt)에 따라 받는 보상. 약 한 달마다 새 기간이 열린다.
 * 사용자 시트 '트레이닝 패스' C2:F3의 무료·프리미엄 총량을 사용한다.
 * standard: 누구나 받는 보상, premium: 프리미엄 패스(800엔, 기간마다 1회)를 사면 더 받는 보상
 */
export const TRAINING_PASS = {
  days: 30,
  standard: SHEET_REWARDS.trainingPass.standard,
  premium: {
    paidOnBuy: 350,
    free: SHEET_REWARDS.trainingPass.premium.free - SHEET_REWARDS.trainingPass.standard.free,
    trainTickets: SHEET_REWARDS.trainingPass.premium.trainTickets - SHEET_REWARDS.trainingPass.standard.trainTickets,
    supportTickets: SHEET_REWARDS.trainingPass.premium.supportTickets - SHEET_REWARDS.trainingPass.standard.supportTickets,
    rainbowShards: SHEET_REWARDS.trainingPass.premium.rainbowShards - SHEET_REWARDS.trainingPass.standard.rainbowShards,
  },
} as const;

/**
 * 트레이닝 패스 시작일(한국서버 날짜). 시트 '트레이닝 패스' A열의 회차별 한섭 날짜를 쓰고,
 * 시트의 마지막 회차 뒤로는 30일 간격으로 이어 붙인다. 시트처럼 (오늘, 목표 시작일) 사이에 시작하는 회차만 센다.
 */
export function passStartsBetween(today: number, target: number, dates: readonly number[] = SHEET_REWARDS.trainingPass.datesKr): number[] {
  const starts = dates.filter((d) => d > today && d < target);
  const last = dates[dates.length - 1];
  if (last !== undefined) for (let d = last + TRAINING_PASS.days; d < target; d += TRAINING_PASS.days) if (d > today) starts.push(d);
  return starts;
}


/**
 * (오늘, 목표 시작일] 사이에 오는 매달 1일. 이번 달 남은 교환은 이미 했을 수도 있어서 넣지 않는다.
 * 초기화(1일 12:00)가 픽업 시작과 같은 시각이라, 목표 시작일이 1일이면 그날 교환분도 넣는다.
 */
export function monthStartsBetween(today: number, target: number): number[] {
  const starts: number[] = [];
  let { y, m } = monthOf(today);
  for (let d = monthStart(y, m + 1); d <= target; d = monthStart(y, m + 1)) {
    starts.push(d);
    ({ y, m } = monthOf(d));
  }
  return starts;
}

/** 흑우팩 판매 하나와 그중 사기로 한 횟수 */
export type JewelPackBuy = JewelPackSale & { bought: number };

/**
 * 사기로 한 흑우팩 중 아직 끝나지 않았고 목표 시작일까지 판매를 시작하는 것. 진행 중인 판매도 고른 횟수만큼 넣는다
 * (이미 산 만큼은 사용자가 횟수를 줄인다). 판매 시작(12:00)이 픽업 시작과 같은 시각이라 목표 시작일에 시작하는 판매도 그 픽업 전에 살 수 있다고 본다.
 * 횟수는 그 판매의 구매 가능 횟수로 자른다
 */
export function jewelPacksBetween(sales: readonly JewelPackSale[], buys: JewelPackBuys, today: number, target: number): JewelPackBuy[] {
  return sales.flatMap((s) => {
    const bought = Math.min(s.count, Math.max(0, Math.floor(buys[s.id] ?? 0)));
    return bought > 0 && s.endKr >= today && s.startKr <= target ? [{ ...s, bought }] : [];
  });
}

/** 흑우팩 판매가 끝나는 시각(유닉스 초): 마지막 판매일 다음 날 한국시간 05:00 (4:59까지 판매) */
export const jewelPackEndsAt = (s: Pick<JewelPackSale, "endKr">) => (s.endKr + 1) * DAY_SEC - KST_OFFSET_SEC + 5 * 3600;

/** 판매 예정 흑우팩을 판매 시작 몇 달 전부터 보여 줄지 */
export const JEWEL_PACK_REVEAL_MONTHS = 4;

/**
 * 판매 예정 흑우팩은 판매 시작 4달 전(4달 전 같은 날, 그날이 없으면 그달 말일)부터 보여 준다.
 * 자료는 모두 갖고 있되 화면과 계산에는 이날부터 쓴다
 */
export function jewelPackRevealFrom(startKr: number): number {
  const { y, m } = monthOf(startKr);
  const d = dayOfMonth(startKr);
  const from = monthStart(y, m - JEWEL_PACK_REVEAL_MONTHS);
  const days = monthStart(y, m - JEWEL_PACK_REVEAL_MONTHS + 1) - from;
  return from + Math.min(d, days) - 1;
}

/** 화면에 보이는 흑우팩: 판매가 끝나지 않았고(서버 시각, 받기 전에는 날짜) 시작 4달 전이 지난 판매 */
export function jewelPackVisible(s: Pick<JewelPackSale, "startKr" | "endKr">, today: number, now: number | null): boolean {
  const notEnded = now === null ? s.endKr >= today : now < jewelPackEndsAt(s);
  return notEnded && today >= jewelPackRevealFrom(s.startKr);
}

/** limited·story: 기간 한정 미션과 스토리 이벤트, cm·legend·loh: 고른 단계에 따른 대회 보상, gift·login: 운영 선물과 특별 로그인 보너스 */
// Keep the existing UI source groups; detailed event categories live in category.
export type IncomeSource = "limited" | "story" | "cm" | "legend" | "loh" | "gift" | "login";
const COMPETITION: IncomeSource[] = ["cm", "legend", "loh"];
const GIFT: IncomeSource[] = ["gift", "login"];

/** 기간이 정해진 쥬얼·티켓 보상 묶음 하나 (기간 한정 미션, 스토리 이벤트 포인트 보상) */
export type Income = Rewards & {
  id: string;
  source: IncomeSource;
  name: string;
  startKr: number;
  endKr: number;
  /** Original JP dates let split rewards match even when KR dates are confirmed. */
  startJp?: number;
  endJp?: number;
  /** Native limited mission group; distinguishes simultaneous campaigns. */
  eventGroupId?: number;
  loginDay?: number;
  free: number;
  trainTickets: number;
  supportTickets: number;
  category?: string;
  reference?: string;
  condition?: string;
  /** Optional receipt date. Legacy rows are counted on their start date. */
  claimKr?: number;
};

export type PlanInput = Materials & {
  /** 오늘 게임 날짜. 05:00 초기화에 바뀌므로 자정~05:00에는 전날이다 */
  today: number;
  /** 목표 픽업 시작일. 픽업은 12:00에 열리므로 그날 05:00 초기화로 받는 데일리까지 모은 쥬얼로 계산한다 */
  target: number;
  paid: number;
  free: number;
  trainTickets: number;
  supportTickets: number;
  monthly: boolean;
  /** 사용자가 넣는 하루 추가 쥬얼(데일리·월정액·이벤트 보상 제외). 쥬얼로 TP를 회복하면 음수. dailyDays만큼 더한다 */
  trainingPerDay?: number;
  pass: PassPlan;
  /** 팀 경기장 클래스. 0이면 넣지 않음 */
  teamClass: TeamClass;
  /** 서클 월간 랭크. 비우면 넣지 않음 */
  circleRank?: CircleRank;
  /** 매달 교환하는 상점 교환처 */
  shop?: ShopSource[];
  incomes: Income[];
  /** 보유 쥬얼에 오늘 데일리(월정액 일일 지급 포함)가 이미 들어 있으면 true. 오늘 몫은 세지 않는다 */
  todayDailyDone?: boolean;
  /** Already received or deliberately omitted rewards, by stable ID. */
  excludedIncomeIds?: string[];
  /** 흑우팩 판매 목록과 판매마다 살 횟수 */
  jewelPacks?: readonly JewelPackSale[];
  jewelPackBuys?: JewelPackBuys;
};

export type Plan = Materials & {
  days: number;
  /** 데일리 미션·월정액 일일 지급을 세는 날 수: 오늘부터 목표 시작일까지(양 끝 포함). 오늘 데일리를 이미 받았으면 하루 적다 */
  dailyDays: number;
  daily: number;
  monthlyFree: number;
  monthlyPaid: number;
  /** 하루 추가 쥬얼 × dailyDays. 음수일 수 있다 */
  training: number;
  /** 트레이닝 패스 기간 수와 그동안 받는 보상 */
  passPeriods: number;
  passFree: number;
  passPaid: number;
  passTrainTickets: number;
  passSupportTickets: number;
  login: number;
  /** 상점 월간 교환: 초기화 횟수와 그동안 바꾸는 티켓 (육성·서포트 같은 수) */
  shopMonths: number;
  shopTickets: number;
  /** 트레이너 메달 교환으로 바꾸는 무지개·금 결정 조각 (각각 같은 수) */
  shopShards: number;
  teamWeeks: number;
  teamTrials: number;
  /** 서클 월간 보상: 받는 달 수, 한 달 쥬얼, 합계 */
  circleMonths: number;
  circlePerMonth: number;
  circle: number;
  /** 사는 흑우팩 판매와 그 유료 쥬얼 합계 */
  packs: JewelPackBuy[];
  packPaid: number;
  /** 오늘 다음 날부터 목표 시작 전날 사이에 시작하는 보상과, 목표 시작일 당일의 로그인 보너스·운영 선물·기념 상점 */
  incomes: Income[];
  eventFree: number;
  /** 챔피언스 미팅·레전드 레이스·리그 오브 히어로즈 */
  competitionFree: number;
  /** 운영 선물과 특별 로그인 보너스 */
  giftFree: number;
  /** Materials earned in this plan, separate from the starting inventory. */
  earnedMaterials: Materials;
  /** 목표 시작일의 예상 보유량 */
  free: number;
  paid: number;
  trainTickets: number;
  supportTickets: number;
};

/** 주년·반주년 기념 상점. 시트 행("4.5th Anniversary … 기념 숍")과 직접 넣은 행("5.5주년 기념 … 교환소")의 이름으로 가린다 */
const isAnniversaryShop = (i: Income) => i.source === "limited" && /Anniversary.*기념 숍|주년 기념.*교환소/.test(i.name);

/**
 * 오늘 이미 시작한 보상은 받았을 수도 있어서 넣지 않는다.
 * 목표 시작일에 시작하는 보상은 바로 받을 수 있는 것(로그인 보너스·운영 선물, 머니·친구 Pt로 바꾸는 기념 상점)만 넣는다.
 * 미션·이벤트·대회는 픽업과 함께 열려 진행해야 받으므로 뺀다
 */
export function incomesBetween(incomes: Income[], today: number, target: number): Income[] {
  const dayOf = (i: Income) => i.claimKr ?? i.startKr;
  return uniqueIncomes(incomes)
    .filter((i) => dayOf(i) > today && (dayOf(i) < target || (dayOf(i) === target && (GIFT.includes(i.source) || isAnniversaryShop(i)))))
    .sort((a, b) => dayOf(a) - dayOf(b));
}

export function plan(input: PlanInput): Plan {
  const days = Math.max(0, input.target - input.today);
  const excluded = new Set(input.excludedIncomeIds ?? []);
  const incomes = incomesBetween(input.incomes, input.today, input.target).filter(i => isEventReward(i) && !excluded.has(i.id));
  const sum = (key: "free" | "trainTickets" | "supportTickets") => incomes.reduce((a, i) => a + i[key], 0);

  // 데일리는 05:00에 초기화되고 픽업은 12:00에 열려서, 목표 시작일 당일 몫까지 받고 뽑을 수 있다
  const dailyDays = days === 0 ? 0 : days + (input.todayDailyDone ? 0 : 1);
  const daily = dailyDays * DAILY_MISSION_JEWELS;
  const monthlyFree = input.monthly ? dailyDays * MONTHLY.freePerDay : 0;
  // 월정액은 이미 쓰고 있다고 보고, 30일마다 다시 살 때만 유료 500을 더한다. 오늘 산 몫은 보유 쥬얼에 들어 있다
  const monthlyPaid = input.monthly ? Math.floor(dailyDays / MONTHLY.days) * MONTHLY.paidOnBuy : 0;
  const training = dailyDays * Math.trunc(input.trainingPerDay ?? 0);
  const freeOf = (sources: IncomeSource[]) => incomes.filter((i) => sources.includes(i.source)).reduce((a, i) => a + i.free, 0);
  const competitionFree = freeOf(COMPETITION);
  const giftFree = freeOf(GIFT);
  const eventFree = sum("free") - competitionFree - giftFree;

  const login = Math.floor(days / LOGIN_BONUS.days) * LOGIN_BONUS.jewels;
  const teamWeeks = input.teamClass === 0 ? 0 : mondaysBetween(input.today, input.target + 1); // 목표 시작일이 월요일이면 그날 05:00 지급분도 넣는다
  const teamTrials = teamWeeks * TEAM_TRIALS_WEEKLY[input.teamClass];
  // 서클 월간 보상은 매달 초(1일)에 받는다. 상점 초기화와 같은 달 수를 센다 (이번 달 몫은 이미 받았다)
  const circlePerMonth = circleJewels(input.circleRank);
  const circleMonths = circlePerMonth > 0 ? monthStartsBetween(input.today, input.target).length : 0;
  const circle = circleMonths * circlePerMonth;

  const passPeriods = input.pass === "none" ? 0 : passStartsBetween(input.today, input.target).length;
  const std = TRAINING_PASS.standard;
  const pre = input.pass === "premium" ? TRAINING_PASS.premium : { paidOnBuy: 0, free: 0, trainTickets: 0, supportTickets: 0 };
  const passFree = passPeriods * (std.free + pre.free);
  const passPaid = passPeriods * pre.paidOnBuy;
  const passTrainTickets = passPeriods * (std.trainTickets + pre.trainTickets);
  const passSupportTickets = passPeriods * (std.supportTickets + pre.supportTickets);
  const shop = new Set(input.shop ?? []);
  const chosenShops = SHOP_MONTHLY.filter((s) => shop.has(s.id));
  const shopPerMonth = chosenShops.reduce((a, s) => a + s.perMonth, 0);
  const shopShardsPerMonth = chosenShops.reduce((a, s) => a + s.shardsPerMonth, 0);
  const shopMonths = chosenShops.length > 0 ? monthStartsBetween(input.today, input.target).length : 0;
  const shopTickets = shopMonths * shopPerMonth;
  const shopShards = shopMonths * shopShardsPerMonth;
  const packs = jewelPacksBetween(input.jewelPacks ?? [], input.jewelPackBuys ?? {}, input.today, input.target);
  const packPaid = packs.reduce((a, s) => a + s.jewels * s.bought, 0);
  const earnedMaterials = addRewards([...incomes,
    { free: 0, trainTickets: 0, supportTickets: 0, rainbowShards: input.pass === "premium" ? passPeriods * TRAINING_PASS.premium.rainbowShards : 0 },
    { free: 0, trainTickets: 0, supportTickets: 0, rainbowShards: shopShards, goldShards: shopShards }]);
  const materialTotals = addRewards([earnedMaterials, { ...input, free: 0, trainTickets: 0, supportTickets: 0 }]);

  return {
    rainbowCrystals: materialTotals.rainbowCrystals,
    rainbowShards: materialTotals.rainbowShards,
    goldCrystals: materialTotals.goldCrystals,
    goldShards: materialTotals.goldShards,
    specialTickets: materialTotals.specialTickets,
    earnedMaterials,
    days,
    dailyDays,
    daily,
    monthlyFree,
    monthlyPaid,
    training,
    passPeriods,
    passFree,
    passPaid,
    passTrainTickets,
    passSupportTickets,
    incomes,
    eventFree,
    competitionFree,
    login,
    shopMonths,
    shopTickets,
    shopShards,
    teamWeeks,
    teamTrials,
    circleMonths,
    circlePerMonth,
    circle,
    giftFree,
    packs,
    packPaid,
    // 쥬얼로 TP를 회복하는 값이 커도 무료 쥬얼은 0개 아래로 내려가지 않는다
    free: Math.max(0, input.free + daily + training + monthlyFree + passFree + eventFree + competitionFree + giftFree + login + teamTrials + circle),
    paid: input.paid + monthlyPaid + passPaid + packPaid,
    trainTickets: input.trainTickets + passTrainTickets + shopTickets + sum("trainTickets"),
    supportTickets: input.supportTickets + passSupportTickets + shopTickets + sum("supportTickets"),
  };
}

/** 목표 픽업에서 돌릴 수 있는 횟수. 유료 전용 가챠는 유료 쥬얼만 쓰고 티켓은 못 쓴다 */
export function pullsFor(p: Plan, lane: "train" | "support", paidOnly: boolean) {
  if (paidOnly) {
    const fromJewels = Math.floor(p.paid / JEWELS_PER_PULL);
    return { fromJewels, fromTickets: 0, total: fromJewels };
  }
  const fromJewels = Math.floor((p.free + p.paid) / JEWELS_PER_PULL);
  const fromTickets = lane === "train" ? p.trainTickets : p.supportTickets;
  return { fromJewels, fromTickets, total: fromJewels + fromTickets };
}

/**
 * 여러 픽업 계획에서 픽업 하나. pulls는 그 픽업에서 돌릴 생각인 횟수(0이면 확인만), freePulls는 그 픽업 전용 무료 뽑기 횟수.
 * end는 픽업 마지막 날(그날 11:59 종료)
 */
export type PlanTarget = { start: number; end?: number; lane: "train" | "support"; paidOnly: boolean; pulls: number; freePulls?: number };

/**
 * 그 픽업에서 뽑는다고 보는 날. 픽업이 열리는 시작일 12:00까지 받는 쥬얼로 뽑는다고 본다.
 * 이미 시작한 픽업은 그 시각이 지났으므로 오늘(지금 가진 쥬얼)로 본다. today는 게임 날짜(05:00에 바뀜)다
 */
export function pullDay(t: Pick<PlanTarget, "start">, today: number): number {
  return Math.max(t.start, today);
}

export type PlanStep = {
  /** 이 픽업 시작일까지 받은 보상만 더한 계획 (앞 픽업에서 쓴 양은 빼지 않음) */
  plan: Plan;
  /** 앞 픽업들에서 쓰고 이 픽업 시작 때 남은 양 */
  before: { free: number; paid: number; trainTickets: number; supportTickets: number };
  /** 이 픽업에서 돌릴 수 있는 최대 횟수 */
  available: number;
  /** 이 픽업의 무료 뽑기 횟수 (다른 픽업으로 넘길 수 없다) */
  freePulls: number;
  /** 계획대로 돌린 횟수와 그중 무료 뽑기·티켓으로 돌린 횟수 */
  pulled: number;
  fromFree: number;
  fromTickets: number;
  /** 모자라서 못 돌린 횟수와 그만큼의 쥬얼 */
  shortPulls: number;
  shortJewels: number;
  /** 이 픽업에서 쓴 뒤 남은 양 */
  after: { free: number; paid: number; trainTickets: number; supportTickets: number };
};

/**
 * 고른 픽업을 날짜 순서대로 돌린다고 보고, 픽업마다 남는 쥬얼과 티켓을 이어서 계산한다.
 * 그 픽업의 무료 뽑기를 가장 먼저 쓰고, 다음으로 픽업 레인의 티켓, 마지막으로 쥬얼을 무료부터 쓴다. 유료 전용 가챠는 유료 쥬얼만 쓴다.
 * 무료 뽑기는 그 픽업에서만 쓸 수 있어서 남아도 다음 픽업으로 넘어가지 않는다.
 * 모자라면 돌릴 수 있는 만큼만 돌리고 다음 픽업으로 넘어간다.
 * targets는 시작일 순으로 넘기고, 넘긴 순서대로 돌린다.
 */
export function planTargets(input: Omit<PlanInput, "target">, targets: PlanTarget[]): PlanStep[] {
  const spent = { free: 0, paid: 0, trainTickets: 0, supportTickets: 0 };
  return targets.map((t) => {
    const p = plan({ ...input, target: pullDay(t, input.today) });
    const before = {
      // 쥬얼로 TP를 회복하는 계획이면 앞 픽업에서 쓴 양보다 줄 수 있다. 0개 아래로 내려가 티켓 횟수까지 깎지 않게 한다
      free: Math.max(0, p.free - spent.free),
      paid: p.paid - spent.paid,
      trainTickets: p.trainTickets - spent.trainTickets,
      supportTickets: p.supportTickets - spent.supportTickets,
    };
    const ticketKey = t.lane === "train" ? "trainTickets" : "supportTickets";
    const freePulls = t.paidOnly ? 0 : Math.max(0, Math.floor(t.freePulls ?? 0));
    const tickets = t.paidOnly ? 0 : before[ticketKey];
    const jewels = t.paidOnly ? before.paid : before.free + before.paid;
    const available = freePulls + tickets + Math.floor(jewels / JEWELS_PER_PULL);
    const want = Math.max(0, Math.floor(t.pulls));
    const pulled = Math.min(want, available);
    const fromFree = Math.min(pulled, freePulls);
    const fromTickets = Math.min(pulled - fromFree, tickets);
    const jewelCost = (pulled - fromFree - fromTickets) * JEWELS_PER_PULL;
    const freeCost = t.paidOnly ? 0 : Math.min(before.free, jewelCost);
    spent[ticketKey] += fromTickets;
    spent.free += freeCost;
    spent.paid += jewelCost - freeCost;
    const shortPulls = want - pulled;
    // 남은 쥬얼로 못 채운 만큼만 더 필요하다 (유료 전용이면 유료 쥬얼 기준)
    const leftJewels = jewels - jewelCost;
    const shortJewels = shortPulls > 0 ? shortPulls * JEWELS_PER_PULL - leftJewels : 0;
    return {
      plan: p,
      before,
      available,
      freePulls,
      pulled,
      fromFree,
      fromTickets,
      shortPulls,
      shortJewels: Math.max(0, shortJewels),
      after: {
        free: before.free - freeCost,
        paid: p.paid - spent.paid,
        trainTickets: p.trainTickets - spent.trainTickets,
        supportTickets: p.supportTickets - spent.supportTickets,
      },
    };
  });
}
