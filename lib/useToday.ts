"use client";

import { useEffect, useState } from "react";
import { dayFromTimestamp } from "./dates";
import { onServerClock, retryServerClock, serverNowMs } from "./serverClock";

/**
 * 서버 기준 1분마다 바뀌는 지금 시각(초). 서버 시각을 아직 못 받았으면 null.
 * 브라우저 시계는 쓰지 않는다: 기기 시계가 틀려도 화면이 한국서버 시각과 같게 바뀌어야 한다
 */
function useServerSeconds(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const ms = serverNowMs();
      setNow(ms === null ? null : Math.floor(ms / 1000));
    };
    const off = onServerClock(tick);
    const timer = window.setInterval(() => {
      retryServerClock();
      tick();
    }, 60_000);
    return () => {
      off();
      window.clearInterval(timer);
    };
  }, []);
  return now;
}

/**
 * 캐시된 페이지는 만들어진 날의 날짜를 들고 있어서, 자정을 넘기거나 한동안 방문이 없던 뒤에는 하루 이상 늦을 수 있다.
 * 첫 화면은 서버가 그린 날짜로 그려 hydration을 맞추고, 그 뒤 서버 시각을 받아 한국 날짜가 더 늦으면 그 날짜로 바꾼다.
 * 열어 둔 채 자정을 넘겨도 1분마다 다시 확인한다.
 */
export function useToday(serverToday: number): number {
  const now = useServerSeconds();
  return now === null ? serverToday : Math.max(serverToday, dayFromTimestamp(now));
}

/**
 * 서버 기준 지금 시각(유닉스 초). 첫 화면은 서버 HTML과 맞추려고 null로 그리고, 마운트한 뒤 서버 시각을 받아 채운다.
 * 픽업(12:00)이나 이벤트(04:59)처럼 날짜 중간에 바뀌는 것을 시각으로 판정할 때 쓴다. 1분마다 다시 읽는다
 */
export function useNow(): number | null {
  return useServerSeconds();
}
