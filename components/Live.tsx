"use client";

import { relative } from "@/lib/dates";
import { useNow } from "@/lib/useToday";

/**
 * "10일 남음" / "3일 후 시작". 종료 3일 이내면 강조색. dark는 이미지 위에 얹을 때.
 * startTs·endTs를 주면 브라우저 시각으로 다시 판정해, 날짜 중간에 이미 끝난 것은 "종료"로 바꾼다
 */
export function Live({
  start,
  end,
  today,
  startTs,
  endTs,
  dark,
}: {
  start: number;
  end: number;
  today: number;
  startTs?: number;
  endTs?: number;
  dark?: boolean;
}) {
  const now = useNow();
  const r = relative(start, end, today, now === null ? undefined : { now, startTs, endTs });
  return <span className={`chip${r.urgent ? " urgent" : ""}${dark ? " dark" : ""}`}>{r.text}</span>;
}
