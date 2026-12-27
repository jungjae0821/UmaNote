/** 응답 상태 코드를 가진 오류. 404처럼 "자료가 없음"을 오류 로그와 구분하는 데 쓴다 */
export class HttpError extends Error {
  url: string;
  status: number;
  constructor(url: string, status: number) {
    super(`${url} ${status}`);
    this.url = url;
    this.status = status;
  }
}

export const isNotFound = (err: unknown) => err instanceof HttpError && err.status === 404;

/** 외부 요청을 기다리는 최대 시간(ms). 상대 서버가 응답을 끝내지 않아도 페이지 그리기가 멈추지 않게 한다 */
export const FETCH_TIMEOUT_MS = 30_000;
export const timeout = (ms = FETCH_TIMEOUT_MS) => AbortSignal.timeout(ms);

/** 외부 API JSON을 Next.js 데이터 캐시에 revalidate초 동안 두고 가져온다 */
export async function fetchJson<T>(url: string, revalidate: number): Promise<T> {
  const res = await fetch(url, { next: { revalidate }, signal: timeout() });
  if (!res.ok) throw new HttpError(url, res.status);
  return res.json() as Promise<T>;
}

/** 실패해도 화면은 대체 값으로 그리되, 원인은 서버 로그에 남긴다.
 * console.error는 개발 모드에서 화면에 에러 창을 띄워서 경고로 남긴다 */
export function logFailure(what: string, err: unknown) {
  console.warn(`[umanote] ${what} 불러오기 실패:`, err);
}

/**
 * 외부 API JSON을 캐시 없이 가져온다. 태그로 한꺼번에 비우는 unstable_cache 안쪽이나,
 * 원본이 너무 커서 데이터 캐시에 두지 않고 줄인 결과만 캐시할 때 쓴다
 */
export async function fetchJsonNoStore<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal: timeout() });
  if (!res.ok) throw new HttpError(url, res.status);
  return res.json() as Promise<T>;
}

/** 캐시 없이 받은 본문(HTML·XML·JS) */
export async function fetchTextNoStore(url: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store", signal: timeout() });
  if (!res.ok) throw new HttpError(url, res.status);
  return res.text();
}

/** 자료를 못 받은 채 그린 페이지를 다시 그리기까지의 시간(초) */
const RETRY_SECONDS = 120;

/**
 * 자료를 못 받고 대체 값으로 그린 페이지를 6시간 동안 두지 않고 곧 다시 그리게 한다.
 * 페이지의 캐시 시간은 그리는 동안 쓴 캐시 중 가장 짧은 시간을 따르므로, 짧은 캐시를 하나 읽어 줄인다.
 * unstable_cache 안쪽에서는 바깥 캐시의 시간이 줄지 않으니, 그 안에서는 실패를 던지고 바깥에서 safe로 감싼다
 */
export async function retrySoon(): Promise<void> {
  try {
    const { unstable_cache } = await import("next/cache");
    await unstable_cache(async () => true, ["retry-soon"], { revalidate: RETRY_SECONDS })();
  } catch {
    // Next.js 밖(테스트·스크립트)에서는 줄일 캐시가 없다
  }
}

/** 실패하면 fallback을 돌려주고 서버 로그에 남긴다. 그 페이지는 곧 다시 그린다 */
export async function safe<T>(what: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    logFailure(what, err);
    await retrySoon();
    return fallback;
  }
}
