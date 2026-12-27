// 공식 채널의 진행 중인 생방송 찾기. API 키 없이 채널의 /live 페이지를 읽는다.
// 방송 중이거나 예약된 방송이 있으면 /live가 그 영상의 시청 페이지를 돌려주고, 없으면 채널 홈을 돌려준다.
// 예약만 된 방송(isUpcoming)·최초 공개(premiere)·다른 채널 영상·퍼가기가 막힌 방송은 빼고, 지금 생방송 중인 것만 고른다

export type LiveChannel = "jp" | "kr";

export type LiveStream = { channel: LiveChannel; id: string; title: string };

export const LIVE_CHANNELS: { channel: LiveChannel; id: string; name: string }[] = [
  { channel: "jp", id: "UCAWxPGGuIfWME2KTLUmSCHw", name: "일본 공식" },
  { channel: "kr", id: "UCdgMWbAY387rhHy8Rrtzq3A", name: "한국 공식" },
];

export const liveUrl = (channelId: string) => `https://www.youtube.com/channel/${channelId}/live`;

/** html의 from 위치에서 시작하는 JSON 객체 하나를 문자열 안의 괄호는 건너뛰며 잘라 낸다 */
function objectAt(html: string, from: number): string | null {
  let depth = 0;
  let inString = false;
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return html.slice(from, i + 1);
  }
  return null;
}

/** html에서 key("...":{)로 시작하는 첫 객체를 읽는다. 없거나 깨졌으면 null */
function jsonAt<T>(html: string, key: string): T | null {
  const at = html.indexOf(key);
  if (at < 0) return null;
  const raw = objectAt(html, at + key.length - 1);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

type VideoDetails = {
  videoId?: string;
  title?: string;
  channelId?: string;
  lengthSeconds?: string;
  isLive?: boolean;
  isUpcoming?: boolean;
  isLiveContent?: boolean;
};
type ViewCount = { isLive?: boolean };
type PrimaryInfo = { title?: { runs?: { text?: string }[] }; dateText?: { simpleText?: string; runs?: { text?: string }[] } };

/**
 * 최초 공개(premiere)인지. 최초 공개는 미리 올린 영상을 틀어 주는 것이라 길이가 정해져 있고(생방송은 "0") 생방송 콘텐츠가 아니다.
 * 플레이어 정보가 빠진 페이지에서는 날짜 칸의 "최초 공개" 글자로 본다
 */
function isPremiere(d: VideoDetails, info: PrimaryInfo | null): boolean {
  if (d.isLiveContent === false) return true;
  if (Number(d.lengthSeconds) > 0) return true;
  const date = info?.dateText?.simpleText ?? info?.dateText?.runs?.map((r) => r.text ?? "").join("") ?? "";
  return /최초\s*공개|premiere|プレミア/i.test(date);
}

/** 시청 페이지의 영상 ID. canonical 주소가 없는 페이지도 있어 og:url·현재 영상 정보까지 본다. 채널 홈이면 null */
const canonicalVideo = (html: string) =>
  linkVideo(html) ??
  html.match(/<meta property="og:url" content="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})/)?.[1] ??
  jsonAt<{ watchEndpoint?: { videoId?: string } }>(html, '"currentVideoEndpoint":{')?.watchEndpoint?.videoId ??
  null;
const linkVideo = (html: string) => html.match(/<link[^>]+rel="canonical"[^>]+href="https:\/\/(?:www\.|m\.)?youtube\.com\/watch\?v=([\w-]{11})/)?.[1] ?? null;

/**
 * /live 페이지 HTML에서 지금 방송 중인 영상. 없으면 null.
 * 클라우드 서버가 받는 페이지("봇이 아닌지 확인", LOGIN_REQUIRED)는 플레이어 정보(videoDetails)에 방송 중 표시가 빠져 있어서,
 * 플레이어 정보와 화면 정보(조회수 칸의 방송 중 표시·채널·제목) 중 있는 것을 합쳐 판정한다
 */
export function parseLivePage(html: string, channelId: string): Omit<LiveStream, "channel"> | null {
  // 페이지 전체가 아니라 이 영상의 재생 정보만 본다(추천 영상 쪽의 같은 글자에 걸리지 않게)
  if (jsonAt<{ playableInEmbed?: boolean }>(html, '"playabilityStatus":{')?.playableInEmbed === false) return null;
  const d = jsonAt<VideoDetails>(html, '"videoDetails":{') ?? {};
  if (d.isUpcoming) return null;
  const id = d.videoId ?? canonicalVideo(html);
  if (!id) return null;
  const live = d.isLive === true || jsonAt<ViewCount>(html, '"videoViewCountRenderer":{')?.isLive === true;
  if (!live) return null;
  const owner = d.channelId ? d.channelId === channelId : JSON.stringify(jsonAt<object>(html, '"videoOwnerRenderer":{') ?? {}).includes(`"browseId":"${channelId}"`);
  if (!owner) return null;
  const info = jsonAt<PrimaryInfo>(html, '"videoPrimaryInfoRenderer":{');
  if (isPremiere(d, info)) return null;
  const title = d.title || info?.title?.runs?.map((r) => r.text ?? "").join("");
  if (!title) return null;
  return { id, title };
}

/** 서버가 받은 /live 페이지가 어떤 모양인지 (/api/live?why=1). 내용은 담지 않는다 */
export function describeLivePage(html: string) {
  return {
    bytes: html.length,
    watchPage: linkVideo(html) !== null,
    videoId: canonicalVideo(html) !== null,
    videoDetails: Object.keys(jsonAt<object>(html, '"videoDetails":{') ?? {}).join(","),
    playability: html.match(/"playabilityStatus":\{"status":"([A-Z_]+)"/)?.[1] ?? null,
    viewCountLive: jsonAt<ViewCount>(html, '"videoViewCountRenderer":{')?.isLive === true,
    consent: html.includes("consent.youtube.com"),
  };
}

/** 확인 결과에 이만큼 연속으로 빠지면 방송이 끝난 것으로 보고 카드를 치운다 (한 번은 잠깐 못 읽은 것일 수 있다) */
export const MISSES_TO_DROP = 2;

/**
 * 화면의 라이브 목록(prev)에 새 확인 결과(next)를 합친다.
 * - 순서를 지켜 자동재생 중인 첫 카드가 뒤로 밀리지 않게 한다.
 * - 결과에서 빠진 방송은 MISSES_TO_DROP번 연속으로 빠져야 치운다 (misses: 방송별 연속으로 빠진 횟수).
 * - 같은 채널에 새 방송이 잡히면 방송을 다시 켠 것으로 보고, 빠진 예전 방송 자리를 바로 새 방송으로 바꾼다.
 * - ended: 플레이어가 끝났다고 알린 방송. 서버 결과가 늦게 따라와도 다시 붙이지 않는다
 */
export function mergeLive(
  prev: LiveStream[],
  next: LiveStream[],
  misses: Record<string, number>,
  ended: ReadonlySet<string>,
): { list: LiveStream[]; misses: Record<string, number> } {
  const fresh = next.filter((n) => !ended.has(n.id));
  const added = fresh.filter((n) => !prev.some((p) => p.id === n.id));
  const used = new Set<string>();
  const nextMisses: Record<string, number> = {};
  const list: LiveStream[] = [];
  for (const p of prev) {
    if (ended.has(p.id)) continue;
    const now = fresh.find((n) => n.id === p.id);
    if (now) {
      list.push(now);
      continue;
    }
    const restarted = added.find((n) => n.channel === p.channel && !used.has(n.id));
    if (restarted) {
      used.add(restarted.id);
      list.push(restarted);
      continue;
    }
    const count = (misses[p.id] ?? 0) + 1;
    if (count < MISSES_TO_DROP) {
      nextMisses[p.id] = count;
      list.push(p);
    }
  }
  for (const a of added) if (!used.has(a.id)) list.push(a);
  return { list, misses: nextMisses };
}
