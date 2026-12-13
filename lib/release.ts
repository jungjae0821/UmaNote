// 한국서버 출시 상태. gametora의 release_ko가 늦게 채워져도 가챠 일정이 있으면 그 날짜로 판단한다.
import type { Banner, Card } from "./gametora";
import { noonTimestamp } from "./dates.ts";

/** 출시 뒤 픽업 배너가 없는 카드(이벤트 보상 등)를 신규로 보는 기간 */
const NEW_DAYS_WITHOUT_BANNER = 14;

export type KrRelease = {
  /** 한국서버 출시일(확정 또는 가챠 일정). 모르면 null */
  day: number | null;
  /** 이 시각(유닉스 초)부터 출시로 본다. 첫 픽업이 열리는 시각(보통 시작일 12:00), 픽업이 없으면 출시일 0시 */
  releaseAt: number | null;
  /** 이 시각(유닉스 초)까지 신규로 표시. 첫 픽업 배너가 닫히는 시각(종료일 11:59:59) */
  newUntil: number | null;
  /** 날짜가 gametora 추정 배너에서 온 것 */
  estimated: boolean;
};

/** banners는 시작일 오름차순이어야 한다 (getBanners가 그렇게 돌려준다) */
export function krRelease(card: Card, banners: Banner[]): KrRelease {
  // 픽업이 아니어도 그 배너에서 처음 뽑기 풀에 들어온 카드(같이 풀리는 R·SR 등)는 그 배너를 첫 배너로 본다
  const first = banners.find(
    (b) => b.lane === card.lane && (b.pickups.some((p) => p.card.id === card.id) || !!b.debuts?.includes(card.id)),
  );
  const day = card.releaseKr ?? first?.start ?? null;
  if (day === null) return { day: null, releaseAt: null, newUntil: null, estimated: false };
  const sameTime = first && first.start <= day + 1 && first.end >= day;
  const midnight = noonTimestamp(day) - 12 * 3600;
  return {
    day,
    // 픽업은 시작일 정오에 열리므로 그때 '예정'을 떼고 '신규'를 붙인다
    releaseAt: sameTime ? Math.max(first.startTs, midnight) : midnight,
    // 픽업은 종료일 정오에 닫히므로 날짜가 아니라 시각으로 끊는다. 픽업 없는 카드는 기간 마지막 날 자정 직전까지
    newUntil: sameTime ? first.endTs : noonTimestamp(day + NEW_DAYS_WITHOUT_BANNER) - 12 * 3600 - 1,
    estimated: card.releaseKr === null && !!first?.estimated,
  };
}

/** 위 결과를 지금(유닉스 초) 기준 상태로: 예정 · 신규 · 출시 */
export function releaseState(r: KrRelease, now: number): "upcoming" | "new" | "released" {
  if (r.releaseAt === null || now < r.releaseAt) return "upcoming";
  return r.newUntil !== null && now <= r.newUntil ? "new" : "released";
}
