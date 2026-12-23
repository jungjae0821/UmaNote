"use client";

import { fit } from "@/lib/img";
import { useNow } from "@/lib/useToday";

type WashCandidate = { art: string; startTs: number; endTs: number };

/**
 * 진행 중 육성 픽업 배너를 흐리게 깐 배경. 픽업은 시작일 12:00에 바뀌므로 날짜가 아니라 서버 시각으로 고르고,
 * 캐시된 페이지에서도 픽업이 바뀌면 따라가도록 1분마다 다시 고른다
 */
export function Wash({
  candidates,
  serverNow,
}: {
  /** 끝나지 않은 일반 육성 픽업 (시작 순) */
  candidates: WashCandidate[];
  /** 페이지를 그린 시각(초). 서버 시각을 받기 전 첫 화면은 이 시각으로 골라 hydration을 맞춘다 */
  serverNow: number;
}) {
  const now = useNow() ?? serverNow;
  const live = candidates.find((c) => c.startTs <= now && now <= c.endTs);
  // 크게 흐려지니 작은 그림이면 된다
  const style = live ? ({ "--wash-img": `url("${fit(live.art, 128).src}")` } as React.CSSProperties) : undefined;
  return <div className="wash" style={style} aria-hidden />;
}
