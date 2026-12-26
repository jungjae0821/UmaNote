import "server-only";
import { unstable_cache } from "next/cache";
import { logFailure } from "./fetchJson";
import { LIVE_CHANNELS, liveUrl, parseLivePage, type LiveStream } from "./youtubeLive";

/** /live 페이지는 1MB가 넘어 데이터 캐시에 두지 않고, 고른 결과만 2분 캐시한다 */
const cachedLiveStreams = unstable_cache(
  async (): Promise<LiveStream[]> => {
    const found = await Promise.all(
      LIVE_CHANNELS.map(async ({ channel, id }) => {
        try {
          const res = await fetch(liveUrl(id), {
            cache: "no-store",
            headers: { "Accept-Language": "ko-KR,ko;q=0.9", "User-Agent": "Mozilla/5.0" },
            signal: AbortSignal.timeout(10_000),
          });
          if (!res.ok) throw new Error(`youtube live ${res.status}`);
          const live = parseLivePage(await res.text(), id);
          return live ? { channel, ...live } : null;
        } catch (err) {
          logFailure(`유튜브 라이브(${channel})`, err);
          return null;
        }
      }),
    );
    return found.filter((s): s is LiveStream => s !== null);
  },
  ["youtube-live"],
  { revalidate: 120 },
);

/** 공식 채널(일본·한국)에서 지금 방송 중인 라이브. 실패하면 빈 목록 */
export async function getLiveStreams(): Promise<LiveStream[]> {
  try {
    return await cachedLiveStreams();
  } catch (err) {
    logFailure("유튜브 라이브", err);
    return [];
  }
}
