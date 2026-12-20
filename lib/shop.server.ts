import "server-only";
import { unstable_cache } from "next/cache";
import { noonTimestamp } from "./dates";
import { isEndUndecided } from "./gachaEnd";
import { getExtendedGachaEnds } from "./scheduleNotices.server";
import { logFailure } from "./fetchJson";
import { JP_GACHA_TAG } from "./jpGacha.server";
import type { JewelPackSale } from "./calcOptions";
import { JEWEL_PACKS, SHOP_ITEMS, STEP_UPS, type ShopItem, type StepUp } from "./shop";
import {
  BASE_SELECT_SCOPE,
  PACKAGE_GID,
  SHEET,
  announceOfUrl,
  buildGachaItems,
  cardTables,
  dayOfTs,
  gachaGroups,
  jewelPacksFromCsv,
  krDates,
  paidSelectFromCsv,
  mergeJewelPacks,
  packsFromPeriods,
  parseJewelPackPeriods,
  parseSelectNotices,
  unionPacks,
  plain,
  type CardTables,
  type KrSpecial,
  type Notice,
  type UmapyoiGacha,
} from "./shopBuild";

const UMAPYOI = "https://umapyoi.net/api/v1";
const GAMETORA = "https://gametora.com/data";
/** 한 번에 새로 읽는 공지 수 상한 (보통 0~2개) */
const MAX_NEW_NOTICES = 12;

// 태그로 한꺼번에 비우기 때문에 안쪽 요청은 따로 캐시하지 않는다
async function json<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json() as Promise<T>;
}

type RawNews = { announce_id: number; title?: string; message?: string; post_at?: number };
const toNotice = (n: RawNews): Notice => ({ id: n.announce_id, title: n.title ?? "", text: plain(n.message ?? ""), postAt: n.post_at });

/** 스냅샷 위에 덧씌울 최신 자료. 캐시 읽기 한도를 아끼려고 바뀐 것만 담는다 */
type ShopOverlay = {
  /** 스냅샷에 없는 새 확정 가챠 */
  items: ShopItem[];
  /** 스냅샷에 없는 새 셀렉트 스텝업 */
  stepUps: StepUp[];
  /** 한국 일정이 새로 확인됐거나 일본 종료일이 연장된 확정 가챠의 날짜 */
  krPatches: Record<string, Pick<ShopItem, "endJp" | "startKr" | "endKr" | "krConfirmed">>;
  /** 시트에 새로 생긴 유료 선택권 팩 (새 주년 회차). 범위·판매 기간은 최신 공지에서 읽는다 */
  paidSelect: ShopItem[];
  /** 시트의 흑우팩 전체 목록. 시트를 못 읽었거나 비어 있으면 null (스냅샷 사용) */
  jewelPacks: JewelPackSale[] | null;
};

/** 확정 가챠 상품의 종료일이 아직 미정인지 (한국 날짜가 확인됐으면 그 날짜를 쓴다) */
const isShopEndUndecided = (i: ShopItem) =>
  i.kind === "random" && i.paid && !i.krConfirmed && i.endJp !== null && isEndUndecided(Number(i.id.split("-").at(-1)), noonTimestamp(i.endJp) - 1);
const markEnd = (i: ShopItem): ShopItem => (isShopEndUndecided(i) ? { ...i, endUndecided: true } : i);

const knownAnnounces = new Set([...SHOP_ITEMS.map((i) => announceOfUrl(i.url)), ...STEP_UPS.map((s) => announceOfUrl(s.url))].filter((id): id is number => id !== null));

const liveOverlay = unstable_cache(
  async (): Promise<ShopOverlay | null> => {
    try {
      const manifest = await json<Record<string, string>>(`${GAMETORA}/manifests/umamusume.json`);
      const gt = <T,>(key: string) => json<T>(`${GAMETORA}/umamusume/${key}.${manifest[key]}.json`);
      const [list, krSpecial, latest, csv] = await Promise.all([
        json<UmapyoiGacha[]>(`${UMAPYOI}/gacha`),
        gt<KrSpecial[]>("ko/gacha/special"),
        Promise.all([json<RawNews[]>(`${UMAPYOI}/news/latest/32/0`), json<RawNews[]>(`${UMAPYOI}/news/latest/32/32`)]).then((p) => p.flat().map(toNotice)),
        fetch(`${SHEET}/gviz/tq?tqx=out:csv&gid=${PACKAGE_GID}`, { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).catch(() => null),
      ]);
      const kr = new Map(krSpecial.map((b) => [b.id, b]));

      // 새로 생긴 확정 가챠·스텝업 공지만 읽는다
      const groups = gachaGroups(list).filter((g) => !knownAnnounces.has(g.announce));
      const newSelect = parseSelectNotices(latest);
      // 카드 이름표(큰 파일)는 새 공지를 읽거나 새 선택권 제외 카드가 있을 때만 받는다
      const needTables = groups.length > 0 || Object.values(newSelect).some((d) => d.exclude?.length);
      let tables: CardTables | null = null;
      if (needTables) {
        const [charCards, supportCards] = await Promise.all([gt<Parameters<typeof cardTables>[0]>("character-cards"), gt<Parameters<typeof cardTables>[1]>("support-cards")]);
        tables = cardTables(charCards, supportCards);
      }
      const notices = new Map<number, Notice>();
      const fromLatest = new Map(latest.map((n) => [n.id, n]));
      for (const id of [...new Set(groups.map((g) => g.announce))].slice(0, MAX_NEW_NOTICES)) {
        const cached = fromLatest.get(id);
        if (cached) notices.set(id, cached);
        else await json<RawNews>(`${UMAPYOI}/news/${id}`).then((n) => notices.set(id, toNotice(n))).catch((err) => logFailure(`일본 공지 ${id}`, err));
      }
      const fresh = tables ? buildGachaItems(groups, notices, kr, tables, (msg) => logFailure("상품정보 스텝업", msg)) : { confirmed: [], stepUps: [] };

      // 스냅샷 때는 한국 일정에 없던 확정 가챠가 이제 한국 일정에 올라왔으면 한국 날짜로 바꾼다
      const noticeEnds = await getExtendedGachaEnds().catch((err) => (logFailure("일본 공지 일정 변경(상품)", err), {} as Record<number, number>));
      const krPatches: ShopOverlay["krPatches"] = {};
      for (const i of SHOP_ITEMS) {
        if (i.kind !== "random" || !i.paid || i.krConfirmed) continue;
        const first = Number(i.id.split("-").at(-1));
        // 연장된 가챠는 스냅샷을 다시 만들기 전에도 새 종료일을 바로 쓴다. 공식 공지나 가챠 목록 중 먼저 바뀐 쪽을 본다
        const listed = list.find((g) => g.id === first)?.end_date;
        const end = noticeEnds[first] ?? (isShopEndUndecided(i) && listed !== undefined && !isEndUndecided(first, listed) ? listed : null);
        const extended = end !== null && i.endJp !== null && dayOfTs(end) > i.endJp;
        const endJp = extended ? dayOfTs(end) : i.endJp;
        const d = krDates(first, [], i.startJp, endJp, kr);
        if (d.krConfirmed || extended) krPatches[i.id] = { ...d, endJp };
      }

      const knownIds = new Set(SHOP_ITEMS.map((i) => i.id));
      const paidSelect = csv ? paidSelectFromCsv(csv, { ...BASE_SELECT_SCOPE, ...newSelect }, tables).filter((i) => !knownIds.has(i.id)) : [];
      // 흑우팩: 시트(끝나는 날은 최신 공지, 없으면 스냅샷 값) + 시트에 없는 최신 공지 판매 + 스냅샷에만 있는 판매.
      // 시트를 못 읽어도 공지에서 새로 찾은 판매는 스냅샷에 더해 캐시에 담는다
      const periods = parseJewelPackPeriods(latest);
      const base = csv ? mergeJewelPacks(jewelPacksFromCsv(csv), periods, new Map(JEWEL_PACKS.map((p) => [p.id, p.endKr]))) : unionPacks(JEWEL_PACKS, packsFromPeriods(periods));
      const packs = unionPacks(base, JEWEL_PACKS);
      return { items: fresh.confirmed, stepUps: fresh.stepUps, krPatches, paidSelect, jewelPacks: packs.length > 0 ? packs : null };
    } catch (err) {
      logFailure("상품정보 자동 갱신 (저장된 자료 사용)", err);
      return null;
    }
  },
  ["shop-overlay-v6"],
  // 일본서버 가챠 자료와 함께 한국시간 0시·6시·12시·18시에 갱신한다. 스케줄이 빠져도 하루 안에는 새로 받는다
  { revalidate: 86_400, tags: [JP_GACHA_TAG] },
);

/**
 * 상품정보·셀렉트 스텝업. 스냅샷(npm run sync:shop)에 0시·6시·12시·18시 자동 갱신으로 받은 새 공지·한국 일정·선택권 시트를 덧씌운다.
 * 갱신에 실패하면 스냅샷만 쓴다
 */
export async function getShopData(): Promise<{ items: ShopItem[]; stepUps: StepUp[] }> {
  const o = await liveOverlay();
  if (!o) return { items: SHOP_ITEMS.map(markEnd), stepUps: STEP_UPS };
  const known = new Set(SHOP_ITEMS.map((i) => i.id));
  const items = [...SHOP_ITEMS.map((i) => (o.krPatches[i.id] ? { ...i, ...o.krPatches[i.id] } : i)), ...[...o.paidSelect, ...o.items].filter((i) => !known.has(i.id))].sort(
    (a, b) => a.startKr - b.startKr || a.id.localeCompare(b.id),
  ).map(markEnd);
  const stepIds = new Set(STEP_UPS.map((s) => s.id));
  const stepUps = [...STEP_UPS, ...o.stepUps.filter((s) => !stepIds.has(s.id))].sort((a, b) => a.startJp - b.startJp || a.lane.localeCompare(b.lane));
  return { items, stepUps };
}

/** 흑우팩 판매 목록. 0시·6시·12시·18시 자동 갱신으로 읽은 시트를 쓰고, 못 읽었으면 스냅샷을 쓴다 */
export async function getJewelPacks(): Promise<JewelPackSale[]> {
  const o = await liveOverlay();
  return o?.jewelPacks ?? JEWEL_PACKS;
}
