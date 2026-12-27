// 서버에서 클라이언트 화면으로 넘기는 가벼운 배너 모양
import { noonTimestamp } from "./dates";
import type { Banner, Lane, NoticeFix, PickupName, SupportType } from "./gametora";
import type { StepUp } from "./shop";
import type { StepBonus } from "./stepUp";
import type { WishBanner } from "./wishlist";

export type ViewCard = { id: number; lane: Lane; name: string; title: string; art: string; rarity: number; supportType?: SupportType };

export type ViewBanner = {
  id: number;
  lane: Lane;
  start: number;
  end: number;
  startTs: number;
  endTs: number;
  art: string | null;
  paidOnly: boolean;
  star3Up: boolean;
  estimated: boolean;
  pickups: (ViewCard & { rate: number; isNew: boolean })[];
  /** 일본 공식 공지에만 있는 새 픽업 (카드 자료가 아직 없어 이름만) */
  pickupNames: PickupName[];
  /** 이 픽업에서 무료로 뽑을 수 있는 총 횟수 (매일 무료 10연 등). 없으면 0 */
  freePulls: number;
  /** 유저가 픽업 카드를 직접 고르는 셀렉트 픽업 */
  selectPickup: boolean;
  /** 연장이 예고됐지만 새 종료일이 아직 없는 배너 */
  endUndecided: boolean;
  /** 제공 비율을 알아서 뽑기 시뮬레이션을 돌릴 수 있는 배너 */
  simulatable: boolean;
  /** 셀렉트 스텝업 가챠 (일본 공지의 단계표). 일반 배너는 없음 */
  stepUp?: StepUpInfo;
  /** 한국 카페 스케줄 공지에 맞춰 날짜를 고친 배너 */
  noticeFix?: NoticeFix | null;
};

export type StepUpInfo = {
  name: string;
  laps: number;
  steps: { cost: number; bonus: StepBonus }[];
  /** 고를 수 있는 ★3·SSR의 일본 출시 기준일 */
  topCutoffJp: number;
  url: string;
};

/** 셀렉트 스텝업을 미래시 배너 모양으로. 한국 일정에 없어서 일본 날짜 + 476일 예상이다 */
export function stepUpBanner(s: StepUp): ViewBanner {
  return {
    id: s.id,
    lane: s.lane,
    start: s.startKr,
    end: s.endKr,
    startTs: noonTimestamp(s.startKr),
    endTs: noonTimestamp(s.endKr) - 60,
    art: s.art,
    paidOnly: true,
    star3Up: false,
    estimated: true,
    pickups: [],
    pickupNames: [],
    freePulls: 0,
    selectPickup: false,
    endUndecided: false,
    simulatable: false,
    stepUp: { name: s.name, laps: s.laps, steps: s.steps, topCutoffJp: s.topCutoffJp, url: s.url },
  };
}

/** 시뮬레이터에 넣을 수 있는 배너: 유료 전용·셀렉트 픽업이 아니고 제공 비율이 있다 */
export const isSimulatable = (b: Banner) => !b.paidOnly && !b.selectPickup && b.hasLineup;

export function toViewBanner(b: Banner, freePulls = 0): ViewBanner {
  return {
    id: b.id,
    lane: b.lane,
    start: b.start,
    end: b.end,
    startTs: b.startTs,
    endTs: b.endTs,
    art: b.art,
    paidOnly: b.paidOnly,
    star3Up: b.star3Up,
    estimated: b.estimated,
    freePulls,
    selectPickup: b.selectPickup,
    endUndecided: !!b.endUndecided,
    simulatable: isSimulatable(b),
    pickupNames: b.pickupNames,
    noticeFix: b.noticeFix,
    pickups: b.pickups.map((p) => ({
      id: p.card.id,
      lane: p.card.lane,
      name: p.card.name,
      title: p.card.title,
      art: p.card.art,
      rarity: p.card.rarity,
      supportType: p.card.supportType,
      rate: p.rate,
      isNew: p.isNew,
    })),
  };
}

/** 카드 목록의 번호, 제공 비율, 신규 여부(1·0) */
type PackedPickup = [number, number, 0 | 1];
const BANNER_DEFAULTS = {
  paidOnly: false,
  star3Up: false,
  estimated: false,
  freePulls: 0,
  selectPickup: false,
  endUndecided: false,
  simulatable: false,
  pickupNames: [] as PickupName[],
  noticeFix: null as NoticeFix | null,
};
type Defaulted = keyof typeof BANNER_DEFAULTS;
type PackedBanner = Omit<ViewBanner, "pickups" | Defaulted> & Partial<Pick<ViewBanner, Defaulted>> & { pickups: PackedPickup[] };
export type PackedBanners = { cards: ViewCard[]; banners: PackedBanner[] };

/** 기본값과 같은 항목은 빼서 보낸다 */
function dropDefaults(b: Omit<ViewBanner, "pickups">) {
  const out: Partial<Omit<ViewBanner, "pickups">> = { ...b };
  for (const k of Object.keys(BANNER_DEFAULTS) as Defaulted[]) {
    const v = out[k];
    if (v === BANNER_DEFAULTS[k] || v === undefined || (Array.isArray(v) && v.length === 0)) delete out[k];
  }
  return out as Omit<PackedBanner, "pickups">;
}

/** 배너 수백 개에 같은 카드가 되풀이되니, 카드는 한 번만 담고 배너에는 카드 번호만 남긴다 */
export function packBanners(list: ViewBanner[]): PackedBanners {
  const cards: ViewCard[] = [];
  const index = new Map<string, number>();
  const banners = list.map(({ pickups, ...b }) => ({
    ...dropDefaults(b),
    pickups: pickups.map(({ rate, isNew, ...card }): PackedPickup => {
      const key = `${card.lane}${card.id}`;
      let i = index.get(key);
      if (i === undefined) {
        i = cards.push(card) - 1;
        index.set(key, i);
      }
      return [i, rate, isNew ? 1 : 0];
    }),
  }));
  return { cards, banners };
}

export function unpackBanners({ cards, banners }: PackedBanners): ViewBanner[] {
  // 기본값의 빈 배열을 배너끼리 같이 쓰지 않게 배너마다 새로 만든다
  return banners.map((b) => ({ ...BANNER_DEFAULTS, pickupNames: [], ...b, pickups:b.pickups.map(([i, rate, isNew]) => ({ ...cards[i], rate, isNew: isNew === 1 })) }));
}

/** 픽업 이름을 한 번씩만 이어 붙인다. 많으면 "외 n명" */
export function pickupLabel(b: ViewBanner, max = 3): string {
  const names = [...new Set([...b.pickups.map((p) => p.name), ...b.pickupNames.map((p) => p.name)])];
  if (b.stepUp) return b.stepUp.name;
  if (names.length === 0) return b.paidOnly ? "유료 쥬얼 전용 가챠" : b.selectPickup ? "셀렉트 픽업 (직접 고르는 픽업)" : "픽업 정보 없음";
  return names.length > max ? `${names.slice(0, max).join(", ")} 외 ${names.length - max}명` : names.join(", ");
}

/** 찜 목록에 저장할 배너 요약 */
export function toWish(b: ViewBanner): WishBanner {
  return {
    id: b.id,
    lane: b.lane,
    name: pickupLabel(b, 2),
    start: b.start,
    end: b.end,
    startTs: b.startTs,
    endTs: b.endTs,
    estimated: b.estimated,
    faces: b.pickups.slice(0, 3).map((p) => p.art),
  };
}
