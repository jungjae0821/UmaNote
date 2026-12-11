import "server-only";
import webpush from "web-push";
import { SITE_URL } from "./site";

/** 푸시 구독 저장소. Vercel 마켓플레이스의 Upstash Redis를 REST로 쓴다(SDK 없이 fetch 한 번).
 * Vercel에서 연결하면 KV_REST_API_URL·KV_REST_API_TOKEN이, Upstash에서 바로 받으면 UPSTASH_REDIS_REST_* 가 들어온다 */
const REDIS_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

const SUBS_KEY = "push:subs";
const LAST_KEY = "push:lastNoticeId";

export function pushConfigured() {
  return Boolean(REDIS_URL && REDIS_TOKEN && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

async function redis<T = unknown>(...command: (string | number)[]): Promise<T> {
  if (!REDIS_URL || !REDIS_TOKEN) throw new Error("Redis 환경변수가 없음");
  const res = await fetch(REDIS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}` },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const json = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || json.error) throw new Error(`Redis ${command[0]}: ${json.error ?? res.status}`);
  return json.result as T;
}

export type StoredSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

/** 브라우저가 보낸 구독을 그대로 믿지 않고 필요한 칸만 꺼낸다. 엔드포인트는 https 주소여야 한다 */
export function cleanSubscription(input: unknown): StoredSubscription | null {
  if (!input || typeof input !== "object") return null;
  const { endpoint, keys } = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== "string" || endpoint.length > 1000) return null;
  try {
    if (new URL(endpoint).protocol !== "https:") return null;
  } catch {
    return null;
  }
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  const b64 = /^[A-Za-z0-9_-]+={0,2}$/;
  if (typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100) return null;
  if (!b64.test(p256dh) || !b64.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

export const saveSubscription = (sub: StoredSubscription) => redis("HSET", SUBS_KEY, sub.endpoint, JSON.stringify(sub));
export const removeSubscription = (endpoint: string) => redis("HDEL", SUBS_KEY, endpoint);

export async function getLastNoticeId(): Promise<number | null> {
  const v = await redis<string | null>("GET", LAST_KEY);
  return v === null ? null : Number(v);
}
export const setLastNoticeId = (id: number) => redis("SET", LAST_KEY, id);

export type PushPayload = { title: string; body: string; url: string; tag: string };

/** 구독자 모두에게 보낸다. 브라우저가 구독을 끊었다고 답하면(404·410) 저장소에서도 지운다 */
export async function sendToAll(payload: PushPayload) {
  webpush.setVapidDetails(SITE_URL.startsWith("https://") ? SITE_URL : "mailto:noreply@example.com", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const all = await redis<string[]>("HVALS", SUBS_KEY);
  const message = JSON.stringify(payload);
  let sent = 0;
  let removed = 0;
  let failed = 0;
  // 한꺼번에 너무 많이 열지 않게 50개씩 나눠 보낸다
  for (let i = 0; i < all.length; i += 50) {
    await Promise.all(
      all.slice(i, i + 50).map(async (raw) => {
        const sub = JSON.parse(raw) as StoredSubscription;
        try {
          await webpush.sendNotification(sub, message, { TTL: 12 * 3600, urgency: "high" });
          sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await removeSubscription(sub.endpoint);
            removed++;
          } else {
            failed++;
            console.warn("[umanote] 푸시 보내기 실패:", status, (err as Error).message);
          }
        }
      }),
    );
  }
  return { total: all.length, sent, removed, failed };
}
