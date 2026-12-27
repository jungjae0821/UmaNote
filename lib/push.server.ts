import "server-only";
import webpush from "web-push";
import { SITE_URL } from "./site";
import { redis, redisConfigured } from "./redis.server";
import { logFailure } from "./fetchJson";

/** 푸시 구독 저장소(Upstash Redis) */
const SUBS_KEY = "push:subs";
const LAST_KEY = "push:lastNoticeId";

export function pushConfigured() {
  return redisConfigured() && Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export type StoredSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

/** 저장해 두는 구독 수 상한. 누가 마구 등록해도 발송이 끝없이 길어지지 않게 한다 */
export const MAX_SUBSCRIPTIONS = 20_000;

/**
 * 브라우저 회사의 웹 푸시 서버만 받는다(크롬·엣지·삼성=FCM, 파이어폭스=Mozilla, 사파리=Apple, 윈도 앱=WNS).
 * 아무 https 주소나 받으면 알림을 보낼 때마다 그 주소로 요청을 대신 보내 주는 셈이 된다
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export const isPushHost = (host: string) => PUSH_HOSTS.some((re) => re.test(host));

/** 브라우저가 보낸 구독을 그대로 믿지 않고 필요한 칸만 꺼낸다. 엔드포인트는 브라우저 푸시 서버의 https 주소여야 한다 */
export function cleanSubscription(input: unknown): StoredSubscription | null {
  if (!input || typeof input !== "object") return null;
  const { endpoint, keys } = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== "string" || endpoint.length > 1000) return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.port !== "" || !isPushHost(url.hostname)) return null;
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

/** 저장한다. 이미 있는 구독은 덮어쓰고, 새 구독은 상한을 넘으면 저장하지 않고 false */
export async function saveSubscription(sub: StoredSubscription): Promise<boolean> {
  const exists = await redis<number>("HEXISTS", SUBS_KEY, sub.endpoint);
  if (!exists && (await redis<number>("HLEN", SUBS_KEY)) >= MAX_SUBSCRIPTIONS) return false;
  await redis("HSET", SUBS_KEY, sub.endpoint, JSON.stringify(sub));
  return true;
}
export const removeSubscription = (endpoint: string) => redis("HDEL", SUBS_KEY, endpoint);

export async function getLastNoticeId(): Promise<number | null> {
  const v = await redis<string | null>("GET", LAST_KEY);
  const n = v === null ? NaN : Number(v);
  // 값이 깨졌으면 처음처럼 지금 최신 글 번호부터 다시 센다
  return Number.isFinite(n) ? n : null;
}
export const setLastNoticeId = (id: number) => redis("SET", LAST_KEY, id);

export type PushPayload = { title: string; body: string; url: string; tag: string };
export type PendingPush = { dataid: number; title: string; payload: PushPayload; cursor: string };

const PENDING_KEY = "push:pending";
const PENDING_TTL_SEC = 24 * 3600;

export async function getPendingPush(): Promise<PendingPush | null> {
  const raw = await redis<string | null>("GET", PENDING_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingPush>;
    if (
      typeof parsed.dataid === "number" &&
      typeof parsed.cursor === "string" &&
      /^\d+$/.test(parsed.cursor) &&
      parsed.payload &&
      typeof parsed.payload.title === "string"
    ) {
      return parsed as PendingPush;
    }
  } catch {}
  return null;
}

export const setPendingPush = (pending: PendingPush | null) =>
  pending ? redis("SET", PENDING_KEY, JSON.stringify(pending), "EX", PENDING_TTL_SEC) : redis("DEL", PENDING_KEY);

/** 구독자 모두에게 보낸다. 브라우저가 구독을 끊었거나(404·410) 저장값이 깨졌으면 저장소에서도 지운다.
 * HSCAN 커서로 나눠 보내므로 중간에 지워도 누락·중복이 생기지 않고, deadlineMs를 넘기면 nextCursor를 돌려준다. */
export async function sendToAll(payload: PushPayload, opts: { cursor?: string; deadlineMs?: number } = {}) {
  webpush.setVapidDetails(SITE_URL.startsWith("https://") ? SITE_URL : "mailto:noreply@example.com", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const total = await redis<number>("HLEN", SUBS_KEY);
  const message = JSON.stringify(payload);
  let cursor = opts.cursor && /^\d+$/.test(opts.cursor) ? opts.cursor : "0";
  let sent = 0;
  let removed = 0;
  let failed = 0;
  let done = false;
  // 한꺼번에 너무 많이 열지 않게 HSCAN으로 약 50개씩 나눠 보낸다
  do {
    if (opts.deadlineMs !== undefined && Date.now() >= opts.deadlineMs) break;
    const [nextCursor, flat] = await redis<[string, string[]]>("HSCAN", SUBS_KEY, cursor, "COUNT", 50);
    const entries: [string, string][] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) entries.push([flat[i], flat[i + 1]]);
    await Promise.all(
      entries.map(async ([field, raw]) => {
        let sub: StoredSubscription | null = null;
        try {
          // 저장된 값 하나가 깨졌다고 나머지 구독자에게 못 보내면 안 된다
          sub = cleanSubscription(JSON.parse(raw));
        } catch (err) {
          logFailure("저장된 푸시 구독 읽기", err);
        }
        if (!sub) {
          await removeSubscription(field);
          removed++;
          return;
        }
        try {
          await webpush.sendNotification(sub, message, { TTL: 12 * 3600, urgency: "high" });
          sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await removeSubscription(field);
            removed++;
          } else {
            failed++;
            console.warn("[umanote] 푸시 보내기 실패:", status, (err as Error).message);
          }
        }
      }),
    );
    cursor = nextCursor;
    done = cursor === "0";
  } while (!done);
  return { total, sent, removed, failed, nextCursor: cursor, done };
}
