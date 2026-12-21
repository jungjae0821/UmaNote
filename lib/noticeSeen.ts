import { mergeSeen, type LatestIds } from "./cafeNotices";
import { readStoredJson, writeStoredJson } from "./storage";

const KEY = "umanote.notices.seen";
export const SEEN_EVENT = "umanote:notices-seen";

export function readSeen(): LatestIds {
  return readStoredJson(KEY, (v) => (v && typeof v === "object" ? (v as LatestIds) : {}), {});
}

/** 공지사항 페이지에서 본 글 번호를 남기고, 사이드바에 알린다 */
export function markSeen(latest: LatestIds) {
  // 저장소를 못 쓰면 표시만 남는다
  writeStoredJson(KEY, mergeSeen(readSeen(), latest));
  window.dispatchEvent(new Event(SEEN_EVENT));
}
