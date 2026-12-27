import "server-only";
import { unstable_cache } from "next/cache";
import { logFailure, retrySoon } from "./fetchJson";

/**
 * 여러 자료를 모아 만든 결과를 캐시하되, 그중 하나라도 못 받은 결과는 캐시에 남기지 않는다.
 * build(strict=true)는 모든 자료를 받아야 결과를 돌려주고, 하나라도 실패하면 던진다(→ 캐시되지 않음).
 * 그때는 이 서버가 마지막으로 제대로 만든 결과를 쓰고, 그것도 없으면 실패한 자료를 빼고 만든
 * build(strict=false) 결과를 짧게(2분) 캐시해 쓴 뒤 곧 다시 시도한다.
 * 대체 결과도 unstable_cache 안에서 만든다. 캐시 밖에서 no-store 요청을 하면 정적 페이지가 동적 페이지로 바뀐다
 */
export function strictCache<A extends (string | number | boolean)[], T>(
  what: string,
  build: (strict: boolean, ...args: A) => Promise<T>,
  keyParts: string[],
  options: { revalidate: number; tags?: string[] },
  fallback: T,
): (...args: A) => Promise<T> {
  const cached = unstable_cache((...args: A) => build(true, ...args), keyParts, options);
  const degraded = unstable_cache((...args: A) => build(false, ...args), [...keyParts, "degraded"], { revalidate: RETRY_MS / 1000, tags: options.tags });
  const lastGood = new Map<string, T>();
  // 실패한 뒤 RETRY_MS 동안은 다시 만들지 않고 기억해 둔 결과를 쓴다. 자료 하나가 오래 죽어 있어도 요청마다 전부 다시 받지 않게
  const failed = new Map<string, { at: number; value: T }>();
  return async (...args: A) => {
    const key = JSON.stringify(args);
    const recent = failed.get(key);
    if (recent && Date.now() - recent.at < RETRY_MS) {
      await retrySoon();
      return recent.value;
    }
    try {
      const value = await cached(...args);
      lastGood.set(key, value);
      failed.delete(key);
      return value;
    } catch (err) {
      logFailure(what, err);
      await retrySoon();
      let value: T;
      if (lastGood.has(key)) value = lastGood.get(key)!;
      else {
        try {
          value = await degraded(...args);
        } catch (err2) {
          logFailure(`${what} (대체)`, err2);
          value = fallback;
        }
      }
      failed.set(key, { at: Date.now(), value });
      return value;
    }
  };
}

const RETRY_MS = 120_000;

/** strict면 실패를 그대로 던지고, 아니면 로그만 남기고 대체 값을 쓴다 */
export async function part<T>(strict: boolean, what: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  if (strict) return fn();
  try {
    return await fn();
  } catch (err) {
    logFailure(what, err);
    return fallback;
  }
}

/** 동시에 limit개까지만 돌린다. 순서는 입력 순서 그대로 */
export async function mapLimit<I, O>(items: I[], limit: number, fn: (item: I) => Promise<O>): Promise<O[]> {
  const out = new Array<O>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
