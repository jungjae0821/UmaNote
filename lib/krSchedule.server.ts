import "server-only";
import { getBoard, todayIso } from "./cafeNotices.server";
import { dayFromIso, DAY_SEC } from "./dates";
import { logFailure } from "./fetchJson";
import { articleText, isSchedulePost, parseSchedule, type ScheduleGacha } from "./krSchedule";

const REVALIDATE = 1800;

export type NoticeSchedule = { gachas: ScheduleGacha[]; url: string }[];

/**
 * 공지 게시판에서 가장 최근 월간 스케줄 글 두 개(이번 달·다음 달)를 읽어 뽑기 일정을 꺼낸다.
 * 게시판이나 글을 못 읽으면 그 글만 빠지고, 모두 실패하면 빈 목록이다.
 */
export async function getNoticeSchedule(): Promise<NoticeSchedule> {
  const posts = (await getBoard("notice")) ?? [];
  const schedule = posts
    .filter((p) => isSchedulePost(p.title))
    .sort((a, b) => b.dataid - a.dataid)
    .slice(0, 2);
  const fallbackDay = dayFromIso(todayIso());
  const out = await Promise.all(
    schedule.map(async (p) => {
      try {
        const res = await fetch(p.url, { next: { revalidate: REVALIDATE } });
        if (!res.ok) throw new Error(`${res.status}`);
        const refDay = p.date ? Math.floor(Date.parse(p.date) / 1000 / DAY_SEC) : fallbackDay;
        const gachas = parseSchedule(articleText(await res.text()), refDay);
        if (gachas.length === 0) throw new Error("뽑기 일정을 찾지 못함(본문 형식 변경?)");
        return { gachas, url: p.url };
      } catch (err) {
        logFailure(`카페 스케줄 공지 ${p.dataid}`, err);
        return null;
      }
    }),
  );
  return out.filter((x): x is NonNullable<typeof x> => x !== null);
}
