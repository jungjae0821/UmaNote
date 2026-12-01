import "server-only";
import { unstable_cache } from "next/cache";
import krIntroVideos from "./data/krIntroVideos.json";
import victoryShorts from "./data/victoryShorts.json";
import { logFailure } from "./fetchJson";
import { dataUrl } from "./gametora";
import { matchVictoryShorts, type OutfitCard } from "./victoryShorts";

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

// 이격 의상의 승리 포즈·고유기 쇼츠 (DheeAida 채널). 직접 확인한 카드 ID별 스냅샷을 먼저 쓰고,
// 그 뒤에 올라온 쇼츠는 하루에 한 번 채널 쇼츠 RSS(최신 15개)를 읽어 gametora 의상명으로 자동으로 짝짓는다.
// 개인 채널이라 지워질 수 있어서 하루에 한 번 oEmbed로 살아 있는지 보고, 지워졌거나 퍼가기가 막혔으면 숨긴다
const victoryShortsSnapshot = (victoryShorts as { videos: Record<string, string> }).videos;
const DHEE_SHORTS_FEED = "https://www.youtube.com/feeds/videos.xml?playlist_id=UUSHLxt6SeLCEizlmBk4rS5aEA";

const newVictoryShorts = unstable_cache(
  async (): Promise<Record<number, string>> => {
    const res = await fetch(DHEE_SHORTS_FEED, { cache: "no-store" });
    if (!res.ok) throw new Error(`youtube feed ${res.status}`);
    const shorts = parseYoutubeFeed(await res.text());
    if (!shorts.some((s) => /Victory Pose/i.test(s.title))) return {};
    const cards = await fetch(await dataUrl("character-cards"), { cache: "no-store" }).then((r) => {
      if (!r.ok) throw new Error(`gametora character-cards ${r.status}`);
      return r.json() as Promise<OutfitCard[]>;
    });
    return matchVictoryShorts(shorts, cards);
  },
  ["victory-shorts-feed"],
  { revalidate: 86400 },
);

/** 이격 카드의 승리 포즈 쇼츠 YouTube ID. 없거나 더 이상 재생할 수 없으면 null */
export async function getVictoryShort(cardId: number): Promise<string | null> {
  let id: string | undefined = victoryShortsSnapshot[String(cardId)];
  if (!id) {
    try {
      id = (await newVictoryShorts())[cardId];
    } catch (err) {
      logFailure("유튜브 승리 포즈 쇼츠", err);
    }
  }
  if (!id) return null;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/shorts/${id}&format=json`, {
      next: { revalidate: 86400 },
    });
    // 404(지워짐)·401(퍼가기 막힘)만 숨기고, 그 밖의 일시적인 실패는 그대로 보여 준다
    if (res.status === 404 || res.status === 401 || res.status === 403) return null;
    return id;
  } catch {
    return id;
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
