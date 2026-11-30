// 상품(선택권·확정 가챠)의 고를 수 있는 / 나오는 카드 범위. 브라우저에서도 쓰므로 스냅샷은 읽지 않는다
import type { Lane, SupportType } from "./gametora";

/** 범위 규칙 하나. 날짜는 일본서버 출시일(일 번호) */
export type ScopeRule = {
  /** 같은 상품 안의 묶음 이름 (제1R 등) */
  label?: string | null;
  from?: number | null;
  to?: number | null;
  types?: SupportType[] | null;
  /** 공지에 적힌 카드만 */
  ids?: number[];
  /** 공지에 적힌 캐릭터의 모든 가챠 의상 */
  chars?: number[];
  exclude?: number[];
  note?: string | null;
};

/** 팝업에 넘기는 가벼운 카드 (★3·SSR만) */
export type ScopeCard = {
  id: number;
  lane: Lane;
  charId: number;
  name: string;
  title: string;
  art: string;
  releaseJp: number | null;
  /** 가챠로 얻는 카드 (이벤트·스토리 보상 제외) */
  gacha: boolean;
  supportType?: SupportType;
};

export function matchesRule(c: ScopeCard, r: ScopeRule): boolean {
  if (r.ids) return r.ids.includes(c.id);
  if (!c.gacha || c.releaseJp === null) return false;
  if (r.chars) return r.chars.includes(c.charId) && (r.to == null || c.releaseJp <= r.to);
  if (r.from != null && c.releaseJp < r.from) return false;
  if (r.to != null && c.releaseJp > r.to) return false;
  if (r.types && (!c.supportType || !r.types.includes(c.supportType))) return false;
  return !r.exclude?.includes(c.id);
}

/** 규칙에 맞는 카드, 최신 출시 순 */
export function cardsForRule(cards: ScopeCard[], lane: Lane, r: ScopeRule): ScopeCard[] {
  return cards
    .filter((c) => c.lane === lane && matchesRule(c, r))
    .sort((a, b) => (b.releaseJp ?? 0) - (a.releaseJp ?? 0) || b.id - a.id);
}
