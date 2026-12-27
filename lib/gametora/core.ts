// gametora 데이터 파일 읽기와 여러 구역이 같이 쓰는 도구. 날짜는 모두 한국(카카오) 서버 기준이다.
import "server-only";
import { unstable_cache } from "next/cache";
import { fetchJson, fetchJsonNoStore, safe, timeout } from "../fetchJson";
import { mapLimit } from "../strictCache.server";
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
// 확인 결과를 묶음 하나로 캐시해 한 번만 읽게 한다. 응답을 못 받은 주소가 하나라도 있으면 던져서 그 결과는 캐시하지 않는다.
// 한꺼번에 수백 개를 열지 않게 8개씩, 주소마다 8초까지만 기다린다
const checkImages = unstable_cache(
  async (urls: string[]): Promise<string[]> => {
    const found = await mapLimit(urls, 8, async (url) => ((await fetch(url, { method: "HEAD", cache: "no-store", signal: timeout(8000) })).ok ? url : null));
    return found.filter((u): u is string => u !== null);
  },
  ["image-exists-v1"],
  { revalidate: 86_400 },
);

/**
 * 아직 안 올라온 이미지가 있어서 있는지 확인한다 (하루 캐시). 확인이 실패하면 모두 없는 것으로 본다.
 * 실패한 결과가 오래 남지 않게 6시간 캐시(unstable_cache) 안에서 부르지 말고, 캐시한 목록을 꺼낸 뒤에 부른다
 */
export async function existingImages(urls: string[]): Promise<Set<string>> {
  if (urls.length === 0) return new Set();
  return safe("gametora 이미지 확인", async () => new Set(await checkImages([...new Set(urls)].sort())), new Set<string>());
}

export { FAR_FUTURE } from "../dates";
