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
    signal: AbortSignal.timeout(5000),
  });
  // 오류 응답은 JSON이 아닐 수 있어서 상태 코드를 먼저 본다
  const json = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || json.error) throw new Error(`Redis ${command[0]}: ${json.error ?? res.status}`);
  return json.result as T;
}

/**
 * 요청한 주소. 앞단 프록시(Vercel·nginx)가 넣는 x-real-ip를 먼저 믿고, 없으면 x-forwarded-for의 마지막 값
 * (맨 앞 값은 요청한 쪽이 마음대로 적어 보낼 수 있다)
 */
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return (real || forwarded || "unknown").slice(0, 64);
}

/**
 * 같은 주소에서 windowSec 안에 max번까지만 허락한다. 한도를 넘으면 false.
 * Lua 스크립트 한 번으로 증가와 만료 시각 설정을 원자적으로 처리한다(REST 왕복 1회).
 */
const RATE_LIMIT_LUA =
  "local n = redis.call('INCR', KEYS[1]) if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n";

export async function withinRateLimit(request: Request, scope: string, max: number, windowSec: number): Promise<boolean> {
  const key = `rl:${scope}:${clientIp(request)}`;
  const n = await redis<number>("EVAL", RATE_LIMIT_LUA, 1, key, windowSec);
  return n <= max;
}
