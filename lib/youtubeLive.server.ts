import "server-only";
import { unstable_cache } from "next/cache";
import { logFailure } from "./fetchJson";
import { describeLivePage, LIVE_CHANNELS, liveUrl, parseLivePage, type LiveStream } from "./youtubeLive";

/** 채널의 /live 페이지. 한국어 페이지를 받는다 */
async function fetchLivePage(channelId: string) {
  return fetch(liveUrl(channelId), {
    cache: "no-store",
    headers: { "Accept-Language": "ko-KR,ko;q=0.9", "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(10_000),
  });
}

/** 채널마다 마지막으로 제대로 읽은 결과. 유튜브를 잠깐 못 읽었을 때 "방송 없음"으로 보지 않고 이걸 쓴다 */
const lastGood = new Map<string, { stream: LiveStream | null; at: number }>();
/** 이보다 오래된 결과는 믿지 않는다 */
const LAST_GOOD_MS = 10 * 60 * 1000;

/** /live 페이지는 1MB가 넘어 데이터 캐시에 두지 않고, 고른 결과만 1분 캐시한다 */
const cachedLiveStreams = unstable_cache(
  async (): Promise<LiveStream[]> => {
    const found = await Promise.all(
      LIVE_CHANNELS.map(async ({ channel, id }) => {
        try {
          const res = await fetchLivePage(id);
          if (!res.ok) throw new Error(`youtube live ${res.status}`);
          const live = parseLivePage(await res.text(), id);
          const stream = live ? { channel, ...live } : null;
          lastGood.set(channel, { stream, at: Date.now() });
          return stream;
        } catch (err) {
          logFailure(`유튜브 라이브(${channel})`, err);
          const prev = lastGood.get(channel);
          return prev && Date.now() - prev.at < LAST_GOOD_MS ? prev.stream : null;
        }
      }),
    );
    return found.filter((s): s is LiveStream => s !== null);
  },
  ["youtube-live"],
  { revalidate: 60 },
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

/** 서버가 받은 /live 페이지의 모양 (캐시 없이). 프로덕션에서 라이브를 못 찾을 때 원인을 보는 데 쓴다 */
export async function diagnoseLive() {
  return Promise.all(
    LIVE_CHANNELS.map(async ({ channel, id }) => {
      try {
        const res = await fetchLivePage(id);
        const html = await res.text();
        return { channel, status: res.status, host: new URL(res.url).host, found: parseLivePage(html, id) !== null, ...describeLivePage(html) };
      } catch (err) {
        return { channel, error: err instanceof Error ? err.name : "error" };
      }
    }),
  );
}
