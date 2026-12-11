import "server-only";

/** Vercel 마켓플레이스의 Upstash Redis를 REST로 쓴다(SDK 없이 fetch 한 번).
 * Vercel에서 연결하면 KV_REST_API_URL·KV_REST_API_TOKEN이, Upstash에서 바로 받으면 UPSTASH_REDIS_REST_* 가 들어온다 */
const REDIS_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

export function redisConfigured() {
  return Boolean(REDIS_URL && REDIS_TOKEN);
}

export async function redis<T = unknown>(...command: (string | number)[]): Promise<T> {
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
