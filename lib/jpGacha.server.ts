import "server-only";
import { unstable_cache } from "next/cache";
import { part, strictCache } from "./strictCache.server";
import { fetchJsonNoStore, logFailure } from "./fetchJson";
import { fetchManifest, gametoraFileUrl } from "./gametoraFiles";
import { mergeJpBanners, missingRegularPickups, parseGachaNotices, pickupKey, type JpBanner, type JpRawBanner, type OfficialGacha, type OfficialNotice, type UmapyoiGacha } from "./jpGacha";

/** 일본서버 가챠 자료를 묶는 캐시 태그. /api/revalidate가 한국시간 0시·6시·12시·18시에 비운다 */
export const JP_GACHA_TAG = "jp-gacha";

const UMAPYOI = "https://umapyoi.net/api/v1/gacha";
// 일본 공식 공지(umamusume.jp/news)를 그대로 옮겨 둔 미러
const NEWS = "https://umapyoi.net/api/v1/news";

// 태그로 한꺼번에 비우기 때문에 안쪽 요청은 따로 캐시하지 않는다
const json = fetchJsonNoStore;

type Manifest = Awaited<ReturnType<typeof fetchManifest>>;

async function gametoraJp(manifestP: Promise<Manifest>): Promise<{ train: JpRawBanner[]; support: JpRawBanner[] }> {
  const manifest = await manifestP;
  const file = (key: string) => json<JpRawBanner[]>(gametoraFileUrl(manifest, key));
  const [train, support] = await Promise.all([file("gacha/char-standard"), file("gacha/support-standard")]);
  return { train, support };
}

type UmapyoiDetail = { id: number; title: string; nameJp: string };
type RawUmapyoiPickup = { id: number; title?: string; chara_data?: { name_jp?: string } };

/**
 * gametora에 아직 없는 새 일반 픽업은 umapyoi 상세에서 픽업 카드 ID를 읽는다 (최근 것 12개까지).
 * 카드 제목·캐릭터 이름도 같이 읽어 공식 공지의 픽업 이름과 맞춘다
 */
async function umapyoiDetails(strict: boolean, ids: number[]): Promise<Record<number, UmapyoiDetail[]>> {
  const result: Record<number, UmapyoiDetail[]> = {};
  const settled = await Promise.allSettled([...ids].sort((a, b) => a - b).slice(-12).map((id) => json<{ pickups?: RawUmapyoiPickup[] }>(`${UMAPYOI}/${id}`).then((d) => [id, d] as const)));
  for (const s of settled) {
    if (s.status === "rejected") {
      if (strict) throw s.reason;
      logFailure("umapyoi 가챠 상세", s.reason);
      continue;
    }
    const [id, detail] = s.value;
    result[id] = (detail.pickups ?? [])
      .filter((p) => Number.isInteger(p.id))
      .map((p) => ({ id: p.id, title: p.title ?? "", nameJp: p.chara_data?.name_jp ?? "" }));
  }
  return result;
}

/** 최근 공식 공지 64개에서 픽업 가챠 공지를 읽는다 */
async function officialGachas(): Promise<OfficialGacha[]> {
  const pages = await Promise.all([json<OfficialNotice[]>(`${NEWS}/latest/32/0`), json<OfficialNotice[]>(`${NEWS}/latest/32/32`)]);
  return parseGachaNotices(pages.flat());
}

type RawCardName = { card_id?: number; support_id?: number; char_id?: number; title_jp?: string; title_ja?: string; name_jp?: string; name_ko?: string };

/**
 * 공식 공지 픽업 이름([의상]이름)을 gametora 카드 ID로 맞추는 표. 아직 없는 새 카드는 빠진다.
 * 새 카드라도 캐릭터가 이미 있으면 한국어 이름을 쓸 수 있게 일본어 → 한국어 캐릭터 이름 표도 만든다
 */
type CardNameTables = { cardIds: Map<string, number>; charNames: Map<string, string>; charIds: Map<string, number> };

async function gametoraCardIds(manifestP: Promise<Manifest>): Promise<CardNameTables> {
  const manifest = await manifestP;
  const [chars, supports] = await Promise.all(["character-cards", "support-cards"].map((key) => json<RawCardName[]>(gametoraFileUrl(manifest, key))));
  const ids = new Map<string, number>();
  for (const c of chars) if (c.card_id && c.title_jp && c.name_jp) ids.set(`train:${pickupKey(c.title_jp, c.name_jp)}`, c.card_id);
  for (const c of supports) if (c.support_id && c.title_ja && c.name_jp) ids.set(`support:${pickupKey(c.title_ja, c.name_jp)}`, c.support_id);
  const names = new Map<string, string>();
  const charIds = new Map<string, number>();
  for (const c of [...chars, ...supports]) {
    if (c.name_jp && c.name_ko) names.set(c.name_jp, c.name_ko);
    if (c.name_jp && c.char_id) charIds.set(c.name_jp, c.char_id);
  }
  return { cardIds: ids, charNames: names, charIds };
}

/**
 * gametora·umapyoi·공식 가챠 공지의 일본서버 픽업 일정을 합친 목록.
 * 두 출처가 모두 실패하면 던진다 (실패는 캐시하지 않고, 부르는 쪽이 기존 gametora 자료로 대신한다)
 */
const jpGachaCore = strictCache(
  "일본서버 가챠 통합 일정",
  async (strict: boolean): Promise<JpBanner[] | null> => {
    // manifest는 한 번만 받아 두 곳에서 같이 쓴다
    const manifest = fetchManifest();
    manifest.catch(() => {});
    const [gt, up, of] = await Promise.allSettled([gametoraJp(manifest), json<UmapyoiGacha[]>(UMAPYOI), officialGachas()]);
    if (gt.status === "rejected") logFailure("gametora 일본서버 가챠", gt.reason);
    if (up.status === "rejected") logFailure("umapyoi 일본서버 가챠", up.reason);
    if (of.status === "rejected") logFailure("일본 공식 가챠 공지", of.reason);
    if (gt.status === "rejected" && up.status === "rejected" && of.status === "rejected") throw new Error("일본서버 가챠 출처를 모두 불러오지 못함");
    // 출처 하나라도 빠진 목록은 24시간 캐시에 남기지 않는다(공식 공지만 늦게 와도 새 픽업이 하루 동안 빠졌다)
    if (strict && [gt, up, of].some((s) => s.status === "rejected")) throw new Error("일본서버 가챠 출처 일부를 불러오지 못함");
    const gametora = gt.status === "fulfilled" ? gt.value : { train: [], support: [] };
    const umapyoi = up.status === "fulfilled" && Array.isArray(up.value) ? up.value : [];
    const known = new Set([...gametora.train, ...gametora.support].map((b) => b.id));
    const details = known.size > 0 ? await umapyoiDetails(strict, missingRegularPickups(known, umapyoi)) : {};
    const cards = Object.fromEntries(Object.entries(details).map(([id, list]) => [id, list.map((d) => d.id)]));
    const official = of.status === "fulfilled" ? of.value : [];
    // 공지 픽업 이름을 카드 ID로 바꾸고(새 카드 임시 주소 → 정식 주소), 새 카드의 캐릭터를 찾는다
    const empty: CardNameTables = { cardIds: new Map(), charNames: new Map(), charIds: new Map() };
    const tables = official.some((o) => o.pickups.length > 0)
      ? await part(strict, "gametora 카드 이름 표", () => gametoraCardIds(manifest), empty)
      : empty;
    return mergeJpBanners({ gametora, umapyoi, umapyoiCards: cards, umapyoiDetails: details, official, ...tables });
  },
  ["jp-gacha-v5"],
  // 평소에는 하루 두 번 태그로 갱신하고, 스케줄이 빠져도 하루 안에는 새로 받는다
  { revalidate: 86_400, tags: [JP_GACHA_TAG] },
  null,
);

/**
 * gametora·umapyoi·공식 가챠 공지의 일본서버 픽업 일정을 합친 목록.
 * 출처를 모두 못 받으면 던진다 (부르는 쪽이 기존 gametora 자료로 대신한다)
 */
export async function getJpGacha(): Promise<JpBanner[]> {
  const list = await jpGachaCore();
  if (list === null) throw new Error("일본서버 가챠 출처를 모두 불러오지 못함");
  return list;
}

/**
 * 가챠 ID → 일본 공식 공지 배너 이미지(936×228). 한일 배너 ID가 같아서 한국 일정 배너에도 쓴다.
 * gametora 게임 내 배너(512×188)보다 선명하고, gametora에 아직 한국 배너가 없는 미래 배너도 채울 수 있다.
 * 상설·유료·확정 가챠까지 모두 담는다. 실패는 캐시하지 않고 던진다
 */
export const getOfficialBannerArt = unstable_cache(
  async (): Promise<Record<number, string>> => {
    const list = await json<UmapyoiGacha[]>(UMAPYOI);
    return Object.fromEntries(list.filter((g) => g.image_url).map((g) => [g.id, g.image_url as string]));
  },
  ["official-banner-art-v1"],
  { revalidate: 86_400, tags: [JP_GACHA_TAG] },
);
