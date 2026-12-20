import "server-only";
import { unstable_cache } from "next/cache";
import { logFailure } from "./fetchJson";
import { isEndUndecided, OUTAGE_NOTICE } from "./gachaEnd";
import { JP_GACHA_TAG } from "./jpGacha.server";
import type { OfficialNotice, UmapyoiGacha } from "./jpGacha";
import { extendedGachaEnds, type NoticeGacha } from "./scheduleNotices";

// 일본 공식 공지(umamusume.jp/news)를 옮겨 둔 미러. 공식 공지가 고쳐지면 같이 고쳐진다
const UMAPYOI = "https://umapyoi.net/api/v1";
const PAGES = [0, 32, 64];
/** 끝난 지 이만큼 지난 가챠는 더 보지 않는다 */
const KEEP_SEC = 60 * 86_400;
const PLACEHOLDER_END = 2_000_000_000;
/** 최근 목록에 없어 따로 읽는 공지 수 상한 */
const MAX_EXTRA = 16;

// 태그로 한꺼번에 비우기 때문에 안쪽 요청은 따로 캐시하지 않는다
async function json<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json() as Promise<T>;
}

/** 최근 공식 공지 96개와, 거기 없더라도 꼭 봐야 하는 공지 */
export async function scheduleNews(extra: number[] = []): Promise<OfficialNotice[]> {
  const latest = (await Promise.all(PAGES.map((o) => json<OfficialNotice[]>(`${UMAPYOI}/news/latest/32/${o}`)))).flat();
  const have = new Set(latest.map((n) => n.announce_id));
  const missing = [...new Set([OUTAGE_NOTICE, ...extra])].filter((id) => !have.has(id)).slice(0, MAX_EXTRA);
  const more = await Promise.all(
    missing.map((id) => json<OfficialNotice>(`${UMAPYOI}/news/${id}`).catch((err) => (logFailure(`일본 공지 ${id}`, err), null))),
  );
  return [...latest, ...more.filter((n): n is OfficialNotice => n !== null)];
}

/** 공식 공지에서 종료일이 늦춰진 일본서버 가챠 (가챠 ID → 새 종료 시각) */
export const getExtendedGachaEnds = unstable_cache(
  async (): Promise<Record<number, number>> => {
    const now = Date.now() / 1000;
    const list = await json<UmapyoiGacha[]>(`${UMAPYOI}/gacha`);
    const gachas = list
      .filter((g) => g.end_date < PLACEHOLDER_END && (g.end_date > now - KEEP_SEC || isEndUndecided(g.id, g.end_date)))
      .map((g): NoticeGacha => ({
        id: g.id,
        lane: g.card_type === "Outfit" ? "train" : "support",
        start: g.start_date,
        end: g.end_date,
        announce: Number(g.image_url?.match(/announce\/(\d+)/)?.[1]) || null,
        pending: isEndUndecided(g.id, g.end_date),
      }));
    const news = await scheduleNews(gachas.flatMap((g) => (g.announce !== null ? [g.announce] : [])));
    return extendedGachaEnds(news, gachas);
  },
  ["jp-gacha-extended-v1"],
  // 일본서버 일정과 함께 한국시간 0시·6시·12시·18시에 새로 만든다
  { revalidate: 86_400, tags: [JP_GACHA_TAG] },
);
