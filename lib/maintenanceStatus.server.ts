import "server-only";
import { BOARDS, postUrl } from "./cafeNotices";
import { getBoard } from "./cafeNotices.server";
import { logFailure } from "./fetchJson";
import { articleText, findSchedule } from "./maintenancePush";
import { isOpenMaintenanceNotice, maintenanceWindow, type MaintenanceWindow } from "./maintenanceStatus";

export const MAINTENANCE_REVALIDATE = 300;

/** 최근 점검 공지 몇 개의 본문을 읽어 점검 시간대를 돌려준다. 못 읽은 글은 빠진다 */
export async function getMaintenanceWindows(): Promise<MaintenanceWindow[]> {
  const fldid = BOARDS.notice.fldid;
  const posts = (await getBoard("notice")) ?? [];
  const candidates = posts
    .filter((p) => isOpenMaintenanceNotice(p.title))
    .sort((a, b) => b.dataid - a.dataid)
    .slice(0, 2);
  const windows = await Promise.all(
    candidates.map(async (p) => {
      try {
        const res = await fetch(postUrl(fldid, p.dataid), { next: { revalidate: MAINTENANCE_REVALIDATE } });
        if (!res.ok) throw new Error(`${res.status}`);
        return maintenanceWindow(findSchedule(articleText(await res.text())), p.date, p.url);
      } catch (err) {
        logFailure(`점검 공지 ${p.dataid} 본문`, err);
        return null;
      }
    }),
  );
  return windows.filter((w): w is MaintenanceWindow => w !== null);
}
