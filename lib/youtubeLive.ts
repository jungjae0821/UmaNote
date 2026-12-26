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

type VideoDetails = { videoId?: string; title?: string; channelId?: string; isLive?: boolean; isUpcoming?: boolean };

/** /live 페이지 HTML에서 지금 방송 중인 영상. 없으면 null */
export function parseLivePage(html: string, channelId: string): Omit<LiveStream, "channel"> | null {
  const key = '"videoDetails":{';
  const at = html.indexOf(key);
  if (at < 0) return null;
  const raw = objectAt(html, at + key.length - 1);
  if (!raw) return null;
  let d: VideoDetails;
  try {
    d = JSON.parse(raw) as VideoDetails;
  } catch {
    return null;
  }
  if (!d.videoId || !d.title || d.isLive !== true || d.isUpcoming || d.channelId !== channelId) return null;
  if (html.includes('"playableInEmbed":false')) return null;
  return { id: d.videoId, title: d.title };
}
