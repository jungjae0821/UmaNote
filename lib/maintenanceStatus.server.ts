import "server-only";
import { unstable_cache } from "next/cache";
import { BOARDS, postUrl } from "./cafeNotices";
import { getBoard } from "./cafeNotices.server";
import { logFailure } from "./fetchJson";
import type { OfficialNotice } from "./jpGacha";
import { jpMaintenanceWindows } from "./jpMaintenance";
import { articleText, findSchedule } from "./maintenancePush";
import { maintenanceWindow, openMaintenancePosts, type MaintenanceWindow, type ServerNotice, type ServerNotices } from "./maintenanceStatus";

const REVALIDATE = 300;

/** 한국서버: 다음 카페의 [완료]가 붙지 않은 최근 점검 공지 본문에서 점검 시간대를 읽는다 */
async function krNotice(): Promise<ServerNotice> {
  const posts = await getBoard("notice", REVALIDATE);
  if (!posts) return null;
  const windows = await Promise.all(
    openMaintenancePosts(posts)
      .slice(0, 3)
      .map(async (p) => {
        try {
          const res = await fetch(postUrl(BOARDS.notice.fldid, p.dataid), { next: { revalidate: REVALIDATE } });
          if (!res.ok) throw new Error(`${res.status}`);
          const w = maintenanceWindow(findSchedule(articleText(await res.text())), p.date, p.url);
          if (!w) throw new Error("점검 일정을 찾지 못함");
          return w;
        } catch (err) {
          logFailure(`점검 공지 ${p.dataid} 본문`, err);
          return null;
        }
      }),
  );
  const read = windows.filter((w): w is MaintenanceWindow => w !== null);
  // 점검 공지가 있는데 하나도 못 읽었으면 점검이 없다고 말하지 않는다
  return windows.length > 0 && read.length === 0 ? null : { windows: read };
}

/** 일본서버: 공식 공지(umamusume.jp/news)를 옮겨 둔 umapyoi의 최근 공지 64개. 본문이 커서 읽은 결과만 캐시한다 */
const jpWindows = unstable_cache(
  async (): Promise<MaintenanceWindow[]> => {
    const pages = await Promise.all(
      [0, 32].map(async (o) => {
        const res = await fetch(`https://umapyoi.net/api/v1/news/latest/32/${o}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`${res.status}`);
        return (await res.json()) as OfficialNotice[];
      }),
    );
    const news = pages.flat();
    if (news.length === 0) throw new Error("공지 목록이 비어 있음");
    const windows = jpMaintenanceWindows(news);
    if (!windows) throw new Error("점검 일정을 찾지 못함");
    return windows;
  },
  ["jp-maintenance-v1"],
  { revalidate: REVALIDATE },
);

async function jpNotice(): Promise<ServerNotice> {
  try {
    return { windows: await jpWindows() };
  } catch (err) {
    logFailure("일본서버 점검 공지", err);
    return null;
  }
}

export async function getServerNotices(): Promise<ServerNotices> {
  const [kr, jp] = await Promise.all([krNotice(), jpNotice()]);
  return { kr, jp, checkedAt: Math.floor(Date.now() / 1000) };
}
