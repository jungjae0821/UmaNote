// 서버에서 클라이언트 화면으로 넘기는 가벼운 배너 모양
import type { Banner, Lane, PickupName, SupportType } from "./gametora";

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
  /** 제공 비율을 알아서 뽑기 시뮬레이션을 돌릴 수 있는 배너 */
  simulatable: boolean;
};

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
    simulatable: isSimulatable(b),
    pickupNames: b.pickupNames,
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

/** 픽업 이름을 한 번씩만 이어 붙인다. 많으면 "외 n명" */
export function pickupLabel(b: ViewBanner, max = 3): string {
  const names = [...new Set([...b.pickups.map((p) => p.name), ...b.pickupNames.map((p) => p.name)])];
  if (names.length === 0) return b.paidOnly ? "유료 쥬얼 전용 가챠" : b.selectPickup ? "셀렉트 픽업 (직접 고르는 픽업)" : "픽업 정보 없음";
  return names.length > max ? `${names.slice(0, max).join(", ")} 외 ${names.length - max}명` : names.join(", ");
}
