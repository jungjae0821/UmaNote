import "server-only";
import { unstable_cache } from "next/cache";
import krIntroVideos from "./data/krIntroVideos.json";
import victoryShorts from "./data/victoryShorts.json";
import { logFailure } from "./fetchJson";
import { dataUrl } from "./gametora";
import { matchVictoryShorts, type OutfitCard } from "./victoryShorts";
import { DHEE_SHORTS_FEED, introName, KR_INTRO_FEED, normName, parseYoutubeFeed, type Video } from "./youtubeFeed";

export { parseYoutubeFeed, type Video } from "./youtubeFeed";

/** 일본 우마무스메 공식 채널 (ぱかチューブっ!) */
export const UMA_CHANNEL_URL = "https://www.youtube.com/@UMAMUSUME_official";
const UMA_CHANNEL_ID = "UCAWxPGGuIfWME2KTLUmSCHw";

// 한국 공식 채널(@umamusume_kor)의 「트레센 학원 학생 소개」 재생목록.
// 회차 번호가 일본과 달라서(크로노 제네시스: 일본 Vol.118, 한국 Vol.115) 캐릭터로 맞춘다.
// 스냅샷은 캐릭터 ID별(매일 scripts/sync-videos.mjs가 덧붙임), 그 사이에 올라온 영상은 재생목록 RSS(최신 15개)의 제목 속 이름으로 찾는다.
const krIntroSnapshot = (krIntroVideos as { videos: Record<string, { name: string; id: string }> }).videos;

/** 같은 소개 영상이 한국 공식 채널에 있으면 그 YouTube ID. 없거나 RSS를 못 읽으면 null */
export async function getKrIntroVideo(charId: number, name: string): Promise<string | null> {
  const known = krIntroSnapshot[String(charId)];
  if (known) return known.id;
  try {
    const res = await fetch(KR_INTRO_FEED, {
      next: { revalidate: 21600 },
    });
    if (!res.ok) throw new Error(`youtube feed ${res.status}`);
    const target = normName(name);
    const hit = parseYoutubeFeed(await res.text()).find((v) => {
      const n = introName(v.title);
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
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`youtube feed ${res.status}`);
    return parseYoutubeFeed(await res.text()).slice(0, limit);
  } catch (err) {
    logFailure("유튜브 공식 채널", err);
    return [];
  }
}
