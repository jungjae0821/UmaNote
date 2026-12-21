// gametora 데이터 파일 읽기와 여러 구역이 같이 쓰는 도구. 날짜는 모두 한국(카카오) 서버 기준이다.
import "server-only";
import { unstable_cache } from "next/cache";
import { fetchJson, fetchJsonNoStore, safe } from "../fetchJson";
import { fetchManifest, gametoraFileUrl } from "../gametoraFiles";

export const REVALIDATE = 21_600; // GameTora 6시간

/** 현재 해시가 붙은 데이터 파일 주소 (manifest는 6시간 캐시) */
export async function dataUrl(key: string): Promise<string> {
  return gametoraFileUrl(await fetchManifest(REVALIDATE), key);
}

export async function load<T>(key: string): Promise<T> {
  return fetchJson<T>(await dataUrl(key), REVALIDATE);
}

// 원본 파일(수백 KB)을 데이터 캐시에 두면 페이지를 그릴 때마다 통째로 읽어 Vercel Runtime Cache 읽기 한도를 넘긴다.
// 카드·배너는 원본을 캐시 없이 받아 화면에 필요한 만큼 줄인 결과만 unstable_cache에 둔다
export async function loadFresh<T>(key: string): Promise<T> {
  return fetchJsonNoStore<T>(gametoraFileUrl(await fetchManifest(), key));
}

// 주소마다 fetch 캐시를 두면 페이지를 그릴 때마다 캐시를 수백 번 읽어 Vercel Runtime Cache 한도를 넘긴다.
// 확인 결과를 묶음 하나로 캐시해 한 번만 읽게 한다. 요청이 실패하면 던져서 실패한 결과는 캐시하지 않는다
const checkImages = unstable_cache(
  async (urls: string[]): Promise<string[]> => {
    const found = await Promise.all(
      urls.map(async (url) => ((await fetch(url, { method: "HEAD", cache: "no-store" })).ok ? url : null)),
    );
    return found.filter((u): u is string => u !== null);
  },
  ["image-exists-v1"],
  { revalidate: 86_400 },
);

/** 아직 안 올라온 이미지가 있어서 있는지 확인한다 (하루 캐시). 확인이 실패하면 모두 없는 것으로 본다 */
export async function existingImages(urls: string[]): Promise<Set<string>> {
  if (urls.length === 0) return new Set();
  return safe("gametora 이미지 확인", async () => new Set(await checkImages([...new Set(urls)].sort())), new Set<string>());
}

/** 날짜가 정해지지 않은 자리표시 배너(2099년 등)를 거른다 */
export const FAR_FUTURE = Date.UTC(2035, 0, 1) / 1000;
