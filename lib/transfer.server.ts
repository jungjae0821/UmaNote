import "server-only";
import { redis, redisConfigured } from "./redis.server";
import { randomCode, TRANSFER_TTL_SEC } from "./transfer";

export const transferConfigured = redisConfigured;

const dataKey = (code: string) => `transfer:${code}`;

/** 코드를 만들어 묶음을 10분 동안 둔다. 이미 쓰이는 코드와 겹치면(NX 실패) 다시 뽑는다 */
export async function storeBundle(json: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const code = randomCode();
    const ok = await redis<string | null>("SET", dataKey(code), json, "EX", TRANSFER_TTL_SEC, "NX");
    if (ok === "OK") return code;
  }
  throw new Error("코드를 만들지 못함");
}

/** 묶음을 꺼내면서 지운다. 코드는 한 번만 쓸 수 있다 */
export const takeBundle = (code: string) => redis<string | null>("GETDEL", dataKey(code));

/** 같은 주소에서 짧은 시간에 너무 많이 부르지 못하게 한다(코드 맞히기 방지). 한도를 넘으면 false */
export async function withinLimit(request: Request, action: "create" | "claim", max: number): Promise<boolean> {
  const ip = (request.headers.get("x-forwarded-for")?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
  const key = `transfer:rl:${action}:${ip}`;
  const n = await redis<number>("INCR", key);
  if (n === 1) await redis("EXPIRE", key, TRANSFER_TTL_SEC);
  return n <= max;
}
