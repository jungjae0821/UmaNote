// 유튜브 RSS(Atom) 해석과 피드 주소. 서버 코드와 동기화 스크립트(scripts/sync-videos.mjs)가 같이 쓴다.

export type Video = { id: string; title: string; url: string; thumbnail: string; published: number };

/** 한국 공식 채널(@umamusume_kor)의 「트레센 학원 학생 소개」 재생목록 RSS (최신 15개) */
export const KR_INTRO_FEED = "https://www.youtube.com/feeds/videos.xml?playlist_id=PL4YpP2ZAES2Q0CgHKwcZNH45QQD2lwLvy";
/** DheeAida 채널의 쇼츠만 모은 RSS (최신 15개) */
export const DHEE_SHORTS_FEED = "https://www.youtube.com/feeds/videos.xml?playlist_id=UUSHLxt6SeLCEizlmBk4rS5aEA";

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

/** 이름 비교용 (공백·가운뎃점·마침표 무시) */
export const normName = (s: string) => s.replace(/[\s·・.]/g, "");

/** 「트레센 학원 학생 소개」 제목("Vol.115 「크로노 제네시스」 【…】")의 캐릭터 이름 */
export const introName = (title: string) => /「(.+?)」/.exec(title)?.[1];
