// 미래시에서 찜한 픽업. 홈은 배너 목록을 따로 받지 않으므로 찜할 때의 배너 요약을 함께 저장하고,
// 미래시를 열 때마다 최신 일정으로 고쳐 쓴다. "umanote:이름:버전" 규칙

import type { Lane } from "./gametora";

export const WISH_KEY = "umanote:wish:v1";
/** 같은 탭 안의 다른 화면에 찜 목록이 바뀌었다고 알린다 */
export const WISH_EVENT = "umanote:wish";
/** 저장소가 끝없이 늘지 않게 둔 상한 */
export const WISH_MAX = 30;

export type WishBanner = {
  id: number;
  lane: Lane;
  name: string;
  start: number;
  end: number;
  startTs: number;
  endTs: number;
  estimated: boolean;
  faces: string[];
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** 저장값을 믿지 않고 모양이 맞는 항목만 남긴다. 같은 배너가 두 번 있으면 앞의 것 */
export function parseWish(raw: unknown): WishBanner[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: WishBanner[] = [];
  for (const v of raw as Partial<WishBanner>[]) {
    if (!v || typeof v !== "object") continue;
    if (!isNum(v.id) || seen.has(v.id)) continue;
    if (v.lane !== "train" && v.lane !== "support") continue;
    if (typeof v.name !== "string" || !isNum(v.start) || !isNum(v.end) || !isNum(v.startTs) || !isNum(v.endTs)) continue;
    seen.add(v.id);
    out.push({
      id: v.id,
      lane: v.lane,
      name: v.name,
      start: v.start,
      end: v.end,
      startTs: v.startTs,
      endTs: v.endTs,
      estimated: v.estimated === true,
      faces: Array.isArray(v.faces) ? v.faces.filter((f): f is string => typeof f === "string").slice(0, 3) : [],
    });
    if (out.length >= WISH_MAX) break;
  }
  return out;
}

/** 찜한 순서와 상관없이 시작이 빠른 것부터 */
export const byStart = (a: WishBanner, b: WishBanner) => a.startTs - b.startTs || a.id - b.id;

/** 찜을 켜거나 끈다. 상한을 넘으면 가장 먼저 끝나는 것부터 밀어낸다 */
export function toggleWish(list: WishBanner[], w: WishBanner): WishBanner[] {
  if (list.some((x) => x.id === w.id)) return list.filter((x) => x.id !== w.id);
  const next = [...list, w];
  return next.length > WISH_MAX ? [...next].sort((a, b) => a.endTs - b.endTs).slice(next.length - WISH_MAX) : next;
}

/** 저장해 둔 요약을 최신 배너 요약으로 바꾼다. 바뀐 것이 없으면 같은 배열을 돌려준다 */
export function refreshWish(list: WishBanner[], fresh: WishBanner[]): WishBanner[] {
  const byId = new Map(fresh.map((f) => [f.id, f]));
  let changed = false;
  const next = list.map((w) => {
    const f = byId.get(w.id);
    if (!f || JSON.stringify(f) === JSON.stringify(w)) return w;
    changed = true;
    return f;
  });
  return changed ? next : list;
}

/** 이미 시작한 픽업을 뺀다(now는 유닉스 초). 뺀 것이 없으면 같은 배열을 돌려준다 */
export function dropStarted(list: WishBanner[], now: number): WishBanner[] {
  const next = list.filter((w) => w.startTs > now);
  return next.length === list.length ? list : next;
}

export function readWish(): WishBanner[] {
  try {
    return parseWish(JSON.parse(localStorage.getItem(WISH_KEY) ?? "null"));
  } catch {
    return [];
  }
}

export function writeWish(list: WishBanner[]) {
  try {
    if (list.length > 0) localStorage.setItem(WISH_KEY, JSON.stringify(list));
    else localStorage.removeItem(WISH_KEY);
  } catch {
    // 저장소를 못 쓰면 이번 방문 동안만 기억한다
  }
  window.dispatchEvent(new Event(WISH_EVENT));
}
