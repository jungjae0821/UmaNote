// 상품정보(선택권·랜덤 확정 뽑기권)와 셀렉트 스텝업 가챠. 자료는 scripts/sync-shop.mjs가 만든 스냅샷
import data from "./data/shop.json";
import type { JewelPackSale } from "./calcOptions";
import type { Lane } from "./gametora";
import type { ScopeRule } from "./shopScope";
import type { StepBonus } from "./stepUp";

export type ShopItem = {
  id: string;
  lane: Lane;
  /** select = 골라서 받는 선택권, random = 랜덤으로 확정 등급이 나오는 뽑기권·확정 가챠 */
  kind: "select" | "random";
  /** 현금·유료 쥬얼로 사는 상품 */
  paid: boolean;
  name: string;
  nameJp?: string;
  /** 얻는 방법 (가격·구매 제한 또는 받는 이벤트) */
  how: string;
  startJp: number;
  endJp: number | null;
  startKr: number;
  endKr: number | null;
  /** 연장이 예고됐지만 새 종료일이 아직 없는 가챠 */
  endUndecided?: boolean;
  /** gametora 한국서버 일정에서 확인한 한국 날짜. 아니면 일본 날짜 + 476일 예상 */
  krConfirmed: boolean;
  count: number;
  /** 고르거나 나오는 카드 범위 (글) */
  scope: string | null;
  /** 범위를 카드 목록으로 보여 줄 수 있으면 그 규칙. 자료로 가를 수 없는 범위면 null */
  rules?: ScopeRule[] | null;
  url: string;
  sourceLabel: string;
};

export type StepUp = {
  /** 첫 단계 가챠 ID */
  id: number;
  lane: Lane;
  name: string;
  nameJp: string;
  startJp: number;
  endJp: number;
  startKr: number;
  endKr: number;
  art: string | null;
  /** 1인 바퀴 수 */
  laps: number;
  steps: { cost: number; bonus: StepBonus }[];
  /** 고를 수 있는 ★3·SSR: 이 날까지 가챠로 출시된 카드 */
  topCutoffJp: number;
  /** ★1·★2(R·SR): 이 날까지 가챠로 출시된 카드 */
  lowCutoffJp: number;
  excluded: { id: number | null; name: string }[];
  url: string;
};

export const SHOP_ITEMS = data.items as ShopItem[];
export const STEP_UPS = data.stepUps as StepUp[];
/** 흑우팩 판매 목록 (보상 시트). 사료계산기가 서버에서 읽어 넘긴다 */
export const JEWEL_PACKS = (data.jewelPacks ?? []) as JewelPackSale[];
export const SHOP_CHECKED_AT = data.checkedAt;
export const SHOP_SHEET_URL = data.sources.sheet;
