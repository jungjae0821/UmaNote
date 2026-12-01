import "server-only";
import krIntroVideos from "./data/krIntroVideos.json";
import { logFailure } from "./fetchJson";

/** 일본 우마무스메 공식 채널 (ぱかチューブっ!) */
export const UMA_CHANNEL_URL = "https://www.youtube.com/@UMAMUSUME_official";
const UMA_CHANNEL_ID = "UCAWxPGGuIfWME2KTLUmSCHw";

export type Video = { id: string; title: string; url: string; thumbnail: string; published: number };

const unescape = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1];

/** 유튜브 채널 RSS(Atom)에서 최근 영상 목록만 뽑는다. API 키 없이 채널당 최근 15개가 온다 */
export function parseYoutubeFeed(xml: string): Video[] {
  const videos: Video[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = tag(entry, "yt:videoId");
    const title = tag(entry, "title");
    const published = Date.parse(tag(entry, "published") ?? "");
    if (!id || !title || !Number.isFinite(published)) continue;
    const link = entry.match(/<link rel="alternate" href="([^"]+)"/)?.[1];
    videos.push({
      id,
      title: unescape(title),
      url: link ? unescape(link) : `https://www.youtube.com/watch?v=${id}`,
      thumbnail: entry.match(/<media:thumbnail url="([^"]+)"/)?.[1] ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      published: Math.floor(published / 1000),
    });
  }
  return videos.sort((a, b) => b.published - a.published);
}

// 한국 공식 채널(@umamusume_kor)의 「트레센 학원 학생 소개」 재생목록.
// 회차 번호가 일본과 달라서(크로노 제네시스: 일본 Vol.118, 한국 Vol.115) 캐릭터로 맞춘다.
// 스냅샷은 캐릭터 ID별, 그 뒤에 올라온 영상은 재생목록 RSS(최신 15개)의 제목 속 이름으로 찾는다.
const KR_INTRO_PLAYLIST = "PL4YpP2ZAES2Q0CgHKwcZNH45QQD2lwLvy";
const krIntroSnapshot = (krIntroVideos as { videos: Record<string, { name: string; id: string }> }).videos;
const normName = (s: string) => s.replace(/[\s·・.]/g, "");

/** 같은 소개 영상이 한국 공식 채널에 있으면 그 YouTube ID. 없거나 RSS를 못 읽으면 null */
export async function getKrIntroVideo(charId: number, name: string): Promise<string | null> {
  const known = krIntroSnapshot[String(charId)];
  if (known) return known.id;
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${KR_INTRO_PLAYLIST}`, {
      next: { revalidate: 21600 },
    });
    if (!res.ok) throw new Error(`youtube feed ${res.status}`);
    const target = normName(name);
    const hit = parseYoutubeFeed(await res.text()).find((v) => {
      const n = /「(.+?)」/.exec(v.title)?.[1];
      return n !== undefined && normName(n) === target;
    });
    return hit?.id ?? null;
  } catch (err) {
    logFailure("유튜브 한국 학생 소개", err);
    return null;
  }
}

/** 공식 채널 최근 영상. 실패하면 빈 목록을 돌려주고 홈은 그대로 그린다 */
export async function getUmaVideos(limit = 4): Promise<Video[]> {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${UMA_CHANNEL_ID}`, {
      next: { revalidate: 1800 },
    });
    if (!res.ok) throw new Error(`youtube feed ${res.status}`);
    return parseYoutubeFeed(await res.text()).slice(0, limit);
  } catch (err) {
    logFailure("유튜브 공식 채널", err);
    return [];
  }
}
