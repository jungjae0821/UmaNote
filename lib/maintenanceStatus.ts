/** 홈 제목 줄의 점검 칩. 공지 게시판의 점검 공지와 본문 일정으로 점검 시간대를 만들고, 지금 시각으로 무엇을 띄울지 고른다 */

import { noticeKind, type At, type Schedule } from "./maintenancePush.ts";

export type MaintenanceWindow = {
  /** 유닉스 초 */
  startTs: number;
  /** 끝 시각이 "완료 시까지"거나 없으면 null */
  endTs: number | null;
  url: string;
};

/** 끝이 정해지지 않은 점검은 시작 뒤 이만큼만 "점검 중"으로 본다. [완료]가 붙으면 그 전에 사라진다 */
const OPEN_END_LIMIT = 12 * 3600;

const kst = (year: number, a: At) => Math.floor(Date.UTC(year, a.month - 1, a.day, a.hour - 9, a.minute) / 1000);

/** 칩 후보가 되는 공지: 점검·임시 점검 공지 중 아직 [완료]가 붙지 않은 것 */
export function isOpenMaintenanceNotice(title: string): boolean {
  const kind = noticeKind(title);
  return (kind === "maintenance" || kind === "emergency") && !/\[\s*완료\s*\]/.test(title);
}

/** 본문 일정을 한국 시각 타임스탬프로. 연도는 글 쓴 날로 정하고, 12월 글이 1월 점검을 말하면 다음 해로 넘긴다 */
export function maintenanceWindow(schedule: Schedule | null, postDate: string | null, url: string): MaintenanceWindow | null {
  if (!schedule || !postDate) return null;
  const [y, m] = postDate.split("-").map(Number);
  const year = schedule.start.month < m - 6 ? y + 1 : y;
  const startTs = kst(year, schedule.start);
  let endTs: number | null = null;
  if (schedule.end && schedule.end !== "untilDone") {
    const endYear = schedule.end.month < schedule.start.month ? year + 1 : year;
    endTs = kst(endYear, schedule.end);
    if (endTs <= startTs) return null;
  }
  return { startTs, endTs, url };
}

const hhmm = (ts: number) => new Date((ts + 9 * 3600) * 1000).toISOString().slice(11, 16);
const kstDay = (ts: number) => Math.floor((ts + 9 * 3600) / 86400);

export type MaintenanceChip = { live: boolean; text: string; url: string };

/** 점검 중이면 "점검 중 · ~16:00", 오늘 점검이 아직 시작 전이면 "오늘 12:00 점검", 그 밖에는 띄우지 않는다 */
export function maintenanceChip(windows: MaintenanceWindow[], now: number): MaintenanceChip | null {
  const sorted = [...windows].sort((a, b) => a.startTs - b.startTs);
  for (const w of sorted) {
    const end = w.endTs ?? w.startTs + OPEN_END_LIMIT;
    if (now >= w.startTs && now < end) {
      return { live: true, text: w.endTs === null ? "점검 중" : `점검 중 · ~${hhmm(w.endTs)}`, url: w.url };
    }
  }
  for (const w of sorted) {
    if (now < w.startTs && kstDay(w.startTs) === kstDay(now)) {
      return { live: false, text: `오늘 ${hhmm(w.startTs)} 점검`, url: w.url };
    }
  }
  return null;
}
