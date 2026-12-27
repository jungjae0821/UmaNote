/** 홈의 서버 상태. 공식 점검 공지로 만든 점검 시간대와 지금 시각으로 고른다.
 * 게임 서버에 실제로 접속해 보는 것은 아니다. "온라인"은 열려 있는 점검 공지가 없다는 뜻이다 */

import { noticeKind, type At, type Schedule } from "./maintenancePush.ts";
import { dayFromTimestamp, DAY_SEC, kstDate, yearNear } from "./dates.ts";

export type MaintenanceWindow = {
  /** 유닉스 초 */
  startTs: number;
  /** 끝 시각이 "완료 시까지"거나 없으면 null */
  endTs: number | null;
  /** 끝 시각 대신 공지에 적힌 재개 목표. 시각 없이 날짜만 있으면 그날 끝으로 두고 dayOnly */
  resume?: { ts: number; dayOnly: boolean } | null;
  /** 끝이 없는 점검을 이때까지만 "점검 중"으로 본다. 없으면 재개 목표까지 */
  liveUntil?: number;
  url: string;
};

/** 한 서버의 공지에서 읽은 것. 공지 목록이나 점검 공지 본문을 못 읽었으면 null */
export type ServerNotice = { windows: MaintenanceWindow[] } | null;
export type ServerNotices = { kr: ServerNotice; jp: ServerNotice; /** 공지를 읽은 시각(초) */ checkedAt: number };

/** 한국서버에서 끝이 정해지지 않은 점검은 시작 뒤 이만큼만 "점검 중"으로 본다 */
const OPEN_END_LIMIT = 12 * 3600;
/** 끝 시각이 지나도 완료 표시가 없으면 이만큼은 "종료 미확인"으로 둔다 */
const OVERDUE_LIMIT = 3 * DAY_SEC;

const kst = (year: number, a: At) => Math.floor(Date.UTC(year, a.month - 1, a.day, a.hour - 9, a.minute) / 1000);

const isDone = (title: string) => /\[\s*완료\s*\]/.test(title);
const isExtension = (title: string) => /점검.*연장/.test(title) && !/무점검|보상/.test(title);
const isMaintenance = (title: string) => {
  const kind = noticeKind(title);
  return kind === "maintenance" || kind === "emergency";
};

/** 점검·임시 점검 공지 중 아직 [완료]가 붙지 않은 것 */
export function isOpenMaintenanceNotice(title: string): boolean {
  return isMaintenance(title) && !isDone(title);
}

/** 본문을 읽어 볼 공지. 따로 올라온 "점검 연장 안내"는 바로 앞 점검 공지가 [완료]가 아닐 때만 본다 */
export function openMaintenancePosts<T extends { title: string; dataid: number }>(posts: T[]): T[] {
  const sorted = [...posts].sort((a, b) => b.dataid - a.dataid);
  return sorted.filter((p, i) => {
    if (!isExtension(p.title)) return isOpenMaintenanceNotice(p.title);
    const base = sorted.slice(i + 1).find((q) => isMaintenance(q.title) && !isExtension(q.title));
    return !isDone(p.title) && !(base && isDone(base.title));
  });
}

/** 본문 일정을 한국 시각 타임스탬프로. 연도는 글 쓴 날로 정하고, 12월 글이 1월 점검을 말하면 다음 해로 넘긴다 */
export function maintenanceWindow(schedule: Schedule | null, postDate: string | null, url: string): MaintenanceWindow | null {
  if (!schedule || !postDate) return null;
  const [y, m] = postDate.split("-").map(Number);
  const year = yearNear(y, m, schedule.start.month);
  const startTs = kst(year, schedule.start);
  let endTs: number | null = null;
  if (schedule.end && schedule.end !== "untilDone") {
    const endYear = schedule.end.month < schedule.start.month ? year + 1 : year;
    endTs = kst(endYear, schedule.end);
    if (endTs <= startTs) return null;
  }
  return endTs === null ? { startTs, endTs, liveUntil: startTs + OPEN_END_LIMIT, url } : { startTs, endTs, url };
}

// 한국과 일본은 시간대가 같아 두 서버 모두 +9로 쓴다
const local = kstDate;
const hhmm = (ts: number) => local(ts).toISOString().slice(11, 16);
const md = (ts: number) => `${local(ts).getUTCMonth() + 1}/${local(ts).getUTCDate()}`;
const dayOf = dayFromTimestamp;
const when = (ts: number, now: number) => (dayOf(ts) === dayOf(now) ? hhmm(ts) : `${md(ts)} ${hhmm(ts)}`);

/** maintenance 점검 중 / overdue 끝날 때가 지났는데 종료 공지가 없음 / none 점검 공지 없음 / unknown 공지를 못 읽음 */
export type ServerState = "maintenance" | "overdue" | "none" | "unknown";
export type ServerStatus = { state: ServerState; /** 칩에 쓰는 글: "오프라인 ~16:00", "온라인 · 오늘 12:00 점검", "온라인" */ text: string; url: string | null };

export function serverStatus(notice: ServerNotice, now: number): ServerStatus {
  if (!notice) return { state: "unknown", text: "확인 불가", url: null };
  const windows = [...notice.windows].sort((a, b) => a.startTs - b.startTs);
  const started = windows.filter((w) => now >= w.startTs);

  // 겹친 공지(원래 점검과 연장 안내)는 가장 늦게 끝나는 것을 보여 준다. 끝이 없으면 가장 늦다
  const live = started
    .filter((w) => now < (w.endTs ?? w.liveUntil ?? w.resume?.ts ?? Infinity))
    // 둘 다 끝이 없으면 Infinity - Infinity가 NaN이 되어 정렬이 어긋나므로 따로 비교한다
    .sort((a, b) => (a.endTs === b.endTs ? 0 : a.endTs === null ? -1 : b.endTs === null ? 1 : b.endTs - a.endTs))[0];
  if (live) {
    const { endTs, resume } = live;
    const until = endTs !== null ? when(endTs, now) : resume ? (resume.dayOnly ? md(resume.ts - 1) : when(resume.ts, now)) : null;
    return { state: "maintenance", text: until ? `오프라인 ~${until}` : "오프라인", url: live.url };
  }
  // 끝이 정해지지 않은 점검은 종료 공지가 나올 때까지 "온라인"으로 돌리지 않는다
  const overdue = started.filter((w) => w.endTs === null || now < w.endTs + OVERDUE_LIMIT).at(-1);
  if (overdue) return { state: "overdue", text: "종료 미확인", url: overdue.url };

  const next = windows.find((w) => now < w.startTs && dayOf(w.startTs) === dayOf(now));
  return { state: "none", text: next ? `온라인 · 오늘 ${hhmm(next.startTs)} 점검` : "온라인", url: next?.url ?? null };
}
