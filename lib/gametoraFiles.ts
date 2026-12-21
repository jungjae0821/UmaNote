// gametora 데이터 파일 주소. 파일 이름에 해시가 붙어 있어서 manifest로 현재 파일을 찾는다.
import "server-only";
import { fetchJson, fetchJsonNoStore } from "./fetchJson";

export const GAMETORA_DATA = "https://gametora.com/data";
const MANIFEST_URL = `${GAMETORA_DATA}/manifests/umamusume.json`;

/** 데이터 키(예: "character-cards") → 현재 파일 해시 */
export type Manifest = Record<string, string>;

/** revalidate(초)를 주면 Next.js 데이터 캐시에 두고, 없으면 캐시 없이 받는다 */
export function fetchManifest(revalidate?: number): Promise<Manifest> {
  return revalidate === undefined ? fetchJsonNoStore<Manifest>(MANIFEST_URL) : fetchJson<Manifest>(MANIFEST_URL, revalidate);
}

/** 현재 해시가 붙은 데이터 파일 주소. manifest에 없는 키면 던진다 */
export function gametoraFileUrl(manifest: Manifest, key: string): string {
  const hash = manifest[key];
  if (!hash) throw new Error(`manifest에 ${key} 없음`);
  return `${GAMETORA_DATA}/umamusume/${key}.${hash}.json`;
}
