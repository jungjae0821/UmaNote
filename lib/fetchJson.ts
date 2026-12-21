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

/** 외부 API JSON을 Next.js 데이터 캐시에 revalidate초 동안 두고 가져온다 */
export async function fetchJson<T>(url: string, revalidate: number): Promise<T> {
  const res = await fetch(url, { next: { revalidate } });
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
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new HttpError(url, res.status);
  return res.json() as Promise<T>;
}

/** 캐시 없이 받은 본문(HTML·XML·JS) */
export async function fetchTextNoStore(url: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new HttpError(url, res.status);
  return res.text();
}

/** 실패하면 fallback을 돌려주고 서버 로그에 남긴다 */
export async function safe<T>(what: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    logFailure(what, err);
    return fallback;
  }
}
