import "server-only";
import { unstable_cache } from "next/cache";
import { logFailure } from "./fetchJson";
import { mergeJpBanners, missingRegularPickups, type JpBanner, type JpRawBanner, type UmapyoiGacha } from "./jpGacha";

/** 일본서버 가챠 자료를 묶는 캐시 태그. /api/revalidate가 한국시간 0시·12시에 비운다 */
export const JP_GACHA_TAG = "jp-gacha";

const GAMETORA = "https://gametora.com/data";
const UMAPYOI = "https://umapyoi.net/api/v1/gacha";

// 태그로 한꺼번에 비우기 때문에 안쪽 요청은 따로 캐시하지 않는다
async function json<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json() as Promise<T>;
}

async function gametoraJp(): Promise<{ train: JpRawBanner[]; support: JpRawBanner[] }> {
  const manifest = await json<Record<string, string>>(`${GAMETORA}/manifests/umamusume.json`);
  const file = (key: string) => {
    if (!manifest[key]) throw new Error(`manifest에 ${key} 없음`);
    return json<JpRawBanner[]>(`${GAMETORA}/umamusume/${key}.${manifest[key]}.json`);
  };
  const [train, support] = await Promise.all([file("gacha/char-standard"), file("gacha/support-standard")]);
  return { train, support };
}

/** gametora에 아직 없는 새 일반 픽업은 umapyoi 상세에서 픽업 카드 ID를 읽는다 (최근 것 12개까지) */
async function umapyoiCards(ids: number[]): Promise<Record<number, number[]>> {
  const result: Record<number, number[]> = {};
  const settled = await Promise.allSettled(ids.slice(-12).map((id) => json<{ pickups?: { id: number }[] }>(`${UMAPYOI}/${id}`).then((d) => [id, d] as const)));
  for (const s of settled) {
    if (s.status === "rejected") { logFailure("umapyoi 가챠 상세", s.reason); continue; }
    const [id, detail] = s.value;
    result[id] = (detail.pickups ?? []).map((p) => p.id).filter(Number.isInteger);
  }
  return result;
}

/**
 * gametora·umapyoi의 일본서버 픽업 일정을 합친 목록.
 * 두 출처가 모두 실패하면 던진다 (실패는 캐시하지 않고, 부르는 쪽이 기존 gametora 자료로 대신한다)
 */
export const getJpGacha = unstable_cache(
  async (): Promise<JpBanner[]> => {
    const [gt, up] = await Promise.allSettled([gametoraJp(), json<UmapyoiGacha[]>(UMAPYOI)]);
    if (gt.status === "rejected") logFailure("gametora 일본서버 가챠", gt.reason);
    if (up.status === "rejected") logFailure("umapyoi 일본서버 가챠", up.reason);
    if (gt.status === "rejected" && up.status === "rejected") throw new Error("일본서버 가챠 출처를 모두 불러오지 못함");
    const gametora = gt.status === "fulfilled" ? gt.value : { train: [], support: [] };
    const umapyoi = up.status === "fulfilled" && Array.isArray(up.value) ? up.value : [];
    const known = new Set([...gametora.train, ...gametora.support].map((b) => b.id));
    const cards = known.size > 0 ? await umapyoiCards(missingRegularPickups(known, umapyoi)) : {};
    return mergeJpBanners({ gametora, umapyoi, umapyoiCards: cards });
  },
  ["jp-gacha-v1"],
  // 평소에는 하루 두 번 태그로 갱신하고, 스케줄이 빠져도 하루 안에는 새로 받는다
  { revalidate: 86_400, tags: [JP_GACHA_TAG] },
);
