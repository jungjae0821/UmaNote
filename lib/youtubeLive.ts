// 공식 채널의 진행 중인 생방송 찾기. API 키 없이 채널의 /live 페이지를 읽는다.
// 방송 중이거나 예약된 방송이 있으면 /live가 그 영상의 시청 페이지를 돌려주고, 없으면 채널 홈을 돌려준다.
// 예약만 된 방송(isUpcoming)·다른 채널 영상·퍼가기가 막힌 방송은 빼고, 지금 방송 중인 것만 고른다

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

type VideoDetails = { videoId?: string; title?: string; channelId?: string; isLive?: boolean; isUpcoming?: boolean };
type ViewCount = { isLive?: boolean };
type PrimaryInfo = { title?: { runs?: { text?: string }[] } };

/** 시청 페이지의 영상 ID (canonical 주소). 채널 홈이면 null */
const canonicalVideo = (html: string) => html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1] ?? null;

/**
 * /live 페이지 HTML에서 지금 방송 중인 영상. 없으면 null.
 * 플레이어 정보(videoDetails)를 먼저 보고, 클라우드 서버에서 받아 플레이어 정보가 빠진 페이지("봇이 아닌지 확인")는
 * 화면 정보(조회수 칸의 방송 중 표시·채널·제목)로 판정한다
 */
export function parseLivePage(html: string, channelId: string): Omit<LiveStream, "channel"> | null {
  if (html.includes('"playableInEmbed":false')) return null;
  const d = jsonAt<VideoDetails>(html, '"videoDetails":{');
  if (d?.videoId) {
    if (!d.title || d.isLive !== true || d.isUpcoming || d.channelId !== channelId) return null;
    return { id: d.videoId, title: d.title };
  }
  const id = canonicalVideo(html);
  if (!id) return null;
  if (jsonAt<ViewCount>(html, '"videoViewCountRenderer":{')?.isLive !== true) return null;
  const owner = jsonAt<object>(html, '"videoOwnerRenderer":{');
  if (!owner || !JSON.stringify(owner).includes(`"browseId":"${channelId}"`)) return null;
  const title = jsonAt<PrimaryInfo>(html, '"videoPrimaryInfoRenderer":{')
    ?.title?.runs?.map((r) => r.text ?? "")
    .join("");
  if (!title) return null;
  return { id, title };
}

/** 서버가 받은 /live 페이지가 어떤 모양인지 (/api/live?why=1). 내용은 담지 않는다 */
export function describeLivePage(html: string) {
  return {
    bytes: html.length,
    watchPage: canonicalVideo(html) !== null,
    videoDetails: html.includes('"videoDetails":{'),
    playability: html.match(/"playabilityStatus":\{"status":"([A-Z_]+)"/)?.[1] ?? null,
    viewCountLive: jsonAt<ViewCount>(html, '"videoViewCountRenderer":{')?.isLive === true,
    consent: html.includes("consent.youtube.com"),
  };
}
