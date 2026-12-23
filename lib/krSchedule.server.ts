import "server-only";
import { boardPosts, BOARDS, CAFE, parseBoard, type CafePost } from "./cafeNotices";
import { todayIso } from "./cafeNotices.server";
import snapshot from "./data/krSchedule.json";
import { todayKr } from "./dates";
import { fetchTextNoStore, logFailure } from "./fetchJson";
import { livePosts, mergeNotices, readNotice, type ScheduleNotice } from "./krSchedule";

const SAVED = snapshot.notices as ScheduleNotice[];

/**
 * 월간 스케줄 공지의 뽑기 일정(최신 순). 최근 글 두 개는 새로 읽고, 못 읽은 글과 예전 글은 스냅샷을 쓴다.
 * 배너 캐시(jp-gacha 태그) 안에서 부르므로 안쪽 요청은 따로 캐시하지 않는다
 */
export async function getNoticeSchedule(): Promise<ScheduleNotice[]> {
  const { fldid, label } = BOARDS.notice;
  let board: CafePost[] = [];
  try {
    board = boardPosts(parseBoard(await fetchTextNoStore(`https://m.cafe.daum.net/${CAFE}/${fldid}`), todayIso()), fldid);
    if (board.length === 0) throw new Error("목록을 찾지 못함(페이지 구조 변경?)");
  } catch (err) {
    logFailure(`다음 카페 ${label} 게시판(스케줄)`, err);
  }
  const fresh = await Promise.all(
    livePosts(board, SAVED).map(async (p) => {
      try {
        return readNotice(p, await fetchTextNoStore(p.url), todayKr());
      } catch (err) {
        logFailure(`카페 스케줄 공지 ${p.dataid}`, err);
        return null;
      }
    }),
  );
  return mergeNotices(fresh.filter((n) => n !== null), SAVED);
}
