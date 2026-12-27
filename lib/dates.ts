// 날짜는 "일 번호"(1970-01-01부터 센 날 수)로 다룬다. 한국서버 시간대는 UTC+9.
// 한국과 일본은 시간대가 같아 일본서버 시각도 같은 오프셋으로 다룬다.

/** 하루의 초 */
export const DAY_SEC = 86_400;
/** 하루의 밀리초 */
export const DAY_MS = DAY_SEC * 1000;
/** UTC+9 오프셋(초) */
export const KST_OFFSET_SEC = 9 * 3600;

const DAY = DAY_SEC;
const UTC9 = KST_OFFSET_SEC;

/** 유닉스 타임스탬프(초)를 UTC+9로 옮긴 Date. getUTC*()로 한국(일본) 시각의 연·월·일·시를 읽는다 */
export function kstDate(ts: number): Date {
  return new Date((ts + UTC9) * 1000);
}

/**
 * 연도 없이 "월/일"만 적힌 글의 연도. 글 쓴 때(한국·일본 시각)의 연도를 쓰되,
 * 12월 글이 1월을 말하면 다음 해, 1월 글이 12월을 말하면 지난해로 본다
 */
export function yearNear(postYear: number, postMonth: number, month: number): number {
  if (month < postMonth - 6) return postYear + 1;
  if (month > postMonth + 6) return postYear - 1;
  return postYear;
}

/** yearNear를 글 쓴 시각(유닉스 초)으로 */
export function yearNearTs(postTs: number, month: number): number {
  const d = kstDate(postTs);
  return yearNear(d.getUTCFullYear(), d.getUTCMonth() + 1, month);
}

/** "2026-11-23" 같은 날짜 문자열(UTC 자정 기준) → 일 번호 */
export function dayFromIso(iso: string): number {
  return Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
}

/** 연·월(1–12)·일 → 일 번호 */
export function dayFromYmd(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** 지금 한국 날짜 "2026-11-23" */
export function todayKrIso(now = Date.now()): string {
  return new Date(now + UTC9 * 1000).toISOString().slice(0, 10);
}

/** 유닉스 타임스탬프(초) → UTC+9 기준 일 번호 */
export function dayFromTimestamp(ts: number): number {
  return Math.floor((ts + UTC9) / DAY);
}

/** 그 날(일 번호) 한국 시간 정오의 유닉스 타임스탬프(초). 픽업은 시작하는 날 12:00에 바뀐다 */
export function noonTimestamp(day: number): number {
  return day * DAY + 12 * 3600 - UTC9;
}

/** 지금 이 순간의 한국 날짜 일 번호 */
export function todayKr(now = Date.now()): number {
  return dayFromTimestamp(Math.floor(now / 1000));
}

/**
 * 일본서버가 한국서버보다 앞선 날 수. 한국서버 일정 데이터가 없는 운영 선물(일본 공지)을
 * 한국서버 예상일로 옮길 때만 쓴다
 */
export const SERVER_GAP_DAYS = 476;

/** 날짜가 정해지지 않은 자리표시 일정(2099년 등)을 거르는 기준 (유닉스 초) */
export const FAR_FUTURE = Date.UTC(2035, 0, 1) / 1000;

function parts(day: number) {
  const d = new Date(day * DAY * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: d.getUTCDay() };
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 11/19 */
export function formatMd(day: number): string {
  const p = parts(day);
  return `${p.m}/${p.d}`;
}

/** 2026년 11월 23일 (월) */
export function formatLong(day: number): string {
  const p = parts(day);
  return `${p.y}년 ${p.m}월 ${p.d}일 (${WEEKDAYS[p.w]})`;
}

/** 2026.11.23 */
export function formatFull(day: number): string {
  const p = parts(day);
  return `${p.y}.${String(p.m).padStart(2, "0")}.${String(p.d).padStart(2, "0")}`;
}

/** 12:00 (타임스탬프 기준, UTC+9) */
export function formatTime(ts: number): string {
  const d = kstDate(ts);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** 11/19 12:00 (타임스탬프 기준, UTC+9) */
export function formatMdTime(ts: number): string {
  const d = kstDate(ts);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** 그 달 1일의 일 번호 (month는 1–12, 넘치면 다음 해로) */
export function monthStart(year: number, month: number): number {
  return dayFromYmd(year, month, 1);
}

/** 일 번호가 속한 해와 달 */
export function monthOf(day: number): { y: number; m: number } {
  const p = parts(day);
  return { y: p.y, m: p.m };
}

export function dayOfMonth(day: number): number {
  return parts(day).d;
}

/** 0 = 일요일 */
export function weekdayIndex(day: number): number {
  return parts(day).w;
}

export function weekday(day: number): string {
  return WEEKDAYS[parts(day).w];
}

/** 종료까지 이 일수 이하로 남으면 강조색으로 표시 */
export const URGENT_DAYS = 3;

/**
 * 진행 상태와 상대 시간 문구.
 * 진행 중이면 "n일 남음"(마지막 날이면 "오늘 종료"), 시작 전이면 "n일 후 시작"(내일이면 "내일 시작"), 끝났으면 "종료"
 */
export function relative(
  startDay: number,
  endDay: number,
  today: number,
  /** 시작·종료 시각과 지금 시각(유닉스 초)을 주면, 날짜 중간에 끝나거나 시작하는 것도 시각으로 판정한다 */
  at?: { now: number; startTs?: number; endTs?: number },
): { state: "live" | "soon" | "ended"; text: string; urgent: boolean } {
  if (at?.endTs !== undefined && at.now > at.endTs) return { state: "ended", text: "종료", urgent: false };
  if (at?.startTs !== undefined && at.now < at.startTs && today >= startDay) return { state: "soon", text: "오늘 시작", urgent: false };
  if (today < startDay) {
    const n = startDay - today;
    return { state: "soon", text: n === 1 ? "내일 시작" : `${n}일 후 시작`, urgent: false };
  }
  if (today <= endDay) {
    const n = endDay - today;
    return { state: "live", text: n === 0 ? "오늘 종료" : `${n}일 남음`, urgent: n <= URGENT_DAYS };
  }
  return { state: "ended", text: "종료", urgent: false };
}

/** 생일·날짜까지 남은 날: 오늘 / 내일 / n일 후 */
export function untilText(n: number): string {
  return n === 0 ? "오늘" : n === 1 ? "내일" : `${n}일 후`;
}

/** D-7, D-Day */
export function formatDday(diff: number): string {
  return diff === 0 ? "D-Day" : diff > 0 ? `D-${diff}` : `D+${-diff}`;
}

/** 픽업 남은 날: 시작 전이면 D-n, 이미 시작했으면 "진행 중 · ~종료일" */
export function formatPickupDday(start: number, end: number, today: number): string {
  return start >= today ? formatDday(start - today) : `진행 중 · ~${formatMd(end)}`;
}

/**
 * "날짜 예상" 딱지를 붙이기 시작하는 한국 날짜 (2028-03-20 = 일본서버 2026-11-30 크리스마스 픽업 시작 + 476일).
 * 일본서버가 2026-12-07부터 긴급 점검에 들어가 이때 열려 있던 픽업·이벤트부터는 일정이 바뀔 수 있다.
 * 그 전(데어링 택트 픽업까지)은 일본서버 +476일로 옮긴 예상이라도 딱지 없이 보여 준다
 */
export const ESTIMATE_LABEL_FROM = dayFromYmd(2028, 3, 20);

/** 예상 일정이고 한국 날짜가 위 기준일 이후일 때만 "날짜 예상"을 표시한다 */
export function showEstimate(estimated: boolean, day: number | null): boolean {
  return estimated && (day === null || day >= ESTIMATE_LABEL_FROM);
}
