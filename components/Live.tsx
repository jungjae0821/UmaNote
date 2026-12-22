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
  startOnly,
}: {
  start: number;
  end: number;
  today: number;
  startTs?: number;
  endTs?: number;
  dark?: boolean;
  /** 출시일처럼 시작만 있는 날. 시작 전에만 보이고 그날은 "오늘 시작"이다 */
  startOnly?: boolean;
}) {
  const now = useNow();
  // 시작만 있는 날은 서버가 시작 전이라고 보고 그린 것이라, 서버 시각을 받기 전에는 아직 시작 전으로 본다
  const at = now !== null ? { now, startTs, endTs } : startOnly && startTs !== undefined ? { now: startTs - 1, startTs } : undefined;
  const r = relative(start, end, today, at);
  if (startOnly && r.state !== "soon") return null;
  return <span className={`chip${r.urgent ? " urgent" : ""}${dark ? " dark" : ""}`}>{r.text}</span>;
}
