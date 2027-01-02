// gametora 가챠 배너(한국 일정 + 일본서버 +476일 예상)와 준비 중 카드.
import "server-only";
import { isEndUndecided } from "../gachaEnd";
import { getExtendedGachaEnds } from "../scheduleNotices.server";
import { cache } from "react";
import { bannerArt, jpBannerArt } from "../art";
import { dayFromTimestamp, DAY_SEC, noonTimestamp, SERVER_GAP_DAYS } from "../dates";
import { safe } from "../fetchJson";
import { fixKo } from "../koName";
import { namuCharName } from "../namuKo";
import { parsePendingSlug, pendingSlug, type JpBanner } from "../jpGacha";
import { getJpGacha, getOfficialBannerArt, JP_GACHA_TAG } from "../jpGacha.server";
import { latestFixes } from "../krSchedule";
import { getNoticeSchedule } from "../krSchedule.server";
import { existingImages, FAR_FUTURE, load, loadFresh, REVALIDATE } from "./core";
import { part, strictCache } from "../strictCache.server";
import { cardIndex, getCards, type Card, type Lane } from "./cards";
import { KR_MASTER } from "../krMaster";

// ── 가챠 배너 ─────────────────────────────────────────

type RawBanner = {
  id: number;
  start: number;
  end: number;
  /** 키는 카드 하나의 확률(0.0001% 단위, 7500 = 0.75%), 값은 카드 ID */
  lineup: Record<string, number[]>;
  /** [카드 ID, 확률, 신규 여부] */
  pickups?: [number, number, boolean][];
  /** ★3·★2·★1 확률 합 (기본과 다른 배너만) */
  rarityOdds?: [number, number, number];
  restriction?: string;
};

type RawTimeline = {
  future_char_banners: { id: number; is_estimated: boolean }[];
  future_support_banners: { id: number; is_estimated: boolean }[];
};

export type Pickup = { card: Card; rate: number; isNew: boolean };

export type Banner = {
  id: number;
  lane: Lane;
  startTs: number;
  endTs: number;
  start: number;
  end: number;
  pickups: Pickup[];
  /** 제공 비율 목록(lineup)이 있는 배너. 목록 자체는 크기 때문에 getBannerLineup으로 따로 읽는다 */
  hasLineup: boolean;
  /** gametora가 날짜를 추정한 미래 배너 */
  estimated: boolean;
  /** 한국서버 일정에 없어 일본서버 배너를 +476일로 옮겨 온 배너 */
  jpProjected: boolean;
  /** 유저가 픽업 카드를 직접 고르는 셀렉트 픽업. 정해진 픽업·제공 비율이 없다 */
  selectPickup: boolean;
  /** 유료 쥬얼로만 돌릴 수 있는 배너 */
  paidOnly: boolean;
  /** 일본서버 점검으로 연장될 예정인데 새 종료일이 아직 없는 배너. end·endTs는 원래 종료일이다 */
  endUndecided?: boolean;
  /** ★3 확률이 기본(3%)보다 높은 배너 */
  star3Up: boolean;
  /** 한국서버 배너 이미지. 아직 올라오지 않은 먼 미래 배너는 null */
  art: string | null;
  /** 일본 공식 공지에는 있지만 카드 자료가 아직 없는 새 픽업 (카드 대신 이름만) */
  pickupNames: PickupName[];
  /** 픽업은 아니지만 이 배너에서 처음 뽑기 풀에 들어온 카드 ID (같이 풀리는 R·SR, 픽업 없는 ★1·★2 등) */
  debuts?: number[];
  /** 한국 카페 월간 스케줄 공지와 날짜가 달라 공지 날짜로 고친 배너. 원래(gametora) 일정과 공지 주소 */
  noticeFix: NoticeFix | null;
};

export type NoticeFix = { prevStartTs: number; prevEndTs: number; url: string };

export type PickupName = {
  lane: Lane;
  rarity: number;
  /** 일본어 카드 제목 (괄호 뺌) */
  title: string;
  /** 한국어 이름 (못 찾으면 일본어) */
  name: string;
  nameJp: string;
  isNew: boolean;
  /** umapyoi 상세에서 먼저 알아낸 카드 ID. 모르면 null */
  id: number | null;
  charId: number | null;
  /** 상세 주소. 카드 ID를 알면 정식 주소, 모르면 임시 주소(/characters/p<배너>-<순번>) */
  href: string;
  /** 같은 캐릭터의 기존 카드 그림 (임시). 처음 나오는 캐릭터면 null */
  art: string | null;
};


const OFFICIAL_IMG = "https://prd-info-umamusume.akamaized.net/";


/** 캐시에 두는 배너: 카드 대신 [카드 ID, 확률, 신규] 묶음만 두고, 제공 비율 목록은 뺀다 */
type CachedBanner = Omit<Banner, "pickups"> & { pickups: [number, number, boolean][] };

/**
 * jpProjection: 한국서버 일정이 아직 없는 일본서버 배너(현재 일본에서 진행 중인 것까지)를
 * 일본 날짜 + 476일로 옮겨 덧붙인다. 같은 배너는 한일 ID가 같다.
 */
export async function getBanners(cards?: Card[], opts: { jpProjection?: boolean } = {}): Promise<Banner[]> {
  const [core, list] = await Promise.all([bannerList(!!opts.jpProjection), cards ?? getCards()]);
  const idx = cardIndex(list);
  return core.map((b) => ({
    ...b,
    pickups: b.pickups.flatMap(([id, rate, isNew]) => {
      const card = idx.get(b.lane, id);
      return card ? [{ card, rate, isNew }] : [];
    }),
  }));
}

/** 한 요청 안에서 레이아웃과 페이지가 같은 목록을 두 번 읽지 않게 한다 */
const bannerList = cache(async (jpProjection: boolean) => withFoundArt(await bannerCore(jpProjection)));

/**
 * gametora 이미지만 아직 안 올라왔을 수 있다 (공식 공지 이미지는 이미 공개된 것).
 * 이미지 확인이 잠깐 실패해도 6시간 캐시에 남지 않게 캐시한 목록을 꺼낸 뒤에 고른다
 */
async function withFoundArt(all: CachedBanner[]): Promise<CachedBanner[]> {
  const now = Date.now() / 1000;
  const upcoming = all.filter((b) => b.startTs > now && b.art && !b.art.startsWith(OFFICIAL_IMG));
  if (upcoming.length === 0) return all;
  const found = await existingImages(upcoming.map((b) => b.art as string));
  const missing = new Set(upcoming.filter((b) => !found.has(b.art as string)));
  return missing.size === 0 ? all : all.map((b) => (missing.has(b) ? { ...b, art: null } : b));
}

/**
 * 레이아웃 배경 후보: 끝나지 않은 일반 육성 픽업의 배너 이미지와 기간 (시작 순).
 * 픽업은 시작일 12:00에 바뀌므로 어느 것을 깔지는 화면에서 서버 시각으로 고른다. 카드 목록은 읽지 않는다
 */
export async function getTrainWashes(now: number, max = 4): Promise<{ art: string; startTs: number; endTs: number }[]> {
  return (await bannerList(false))
    .filter((b) => b.lane === "train" && !b.paidOnly && b.art && b.endTs >= now)
    .slice(0, max)
    .map((b) => ({ art: b.art!, startTs: b.startTs, endTs: b.endTs }));
}

/** 시뮬레이터용 제공 비율 목록. 이 배너가 든 원본 파일만 읽는다 */
export async function getBannerLineup(b: Pick<Banner, "id" | "lane" | "paidOnly" | "jpProjected">): Promise<Record<string, number[]>> {
  const keys = b.jpProjected
    ? [b.lane === "train" ? "gacha/char-standard" : "gacha/support-standard"]
    : b.paidOnly
      ? ["ko/gacha/special"]
      : [b.lane === "train" ? "ko/gacha/char-standard" : "ko/gacha/support-standard"];
  for (const key of keys) {
    const raw = await safe(`gametora ${key}`, () => load<RawBanner[]>(key), []);
    const found = raw.find((r) => r.id === b.id);
    if (found) return found.lineup;
  }
  return {};
}

const bannerCore = strictCache(
  "gametora 가챠 배너",
  async (strict: boolean, jpProjection: boolean): Promise<CachedBanner[]> => {
      const [charStd, supStd, special, timeline, cards, official] = await Promise.all([
        loadFresh<RawBanner[]>("ko/gacha/char-standard"),
        loadFresh<RawBanner[]>("ko/gacha/support-standard"),
        part(strict, "gametora 특수 가챠", () => loadFresh<RawBanner[]>("ko/gacha/special"), []),
        part(strict, "gametora 미래 일정", () => loadFresh<RawTimeline>("ko/foresight/timeline"), {
          future_char_banners: [],
          future_support_banners: [],
        }),
        getCards(),
        part(strict, "일본 공식 배너 이미지", getOfficialBannerArt, {} as Record<number, string>),
      ]);
      // 카드 목록 없이 만든 배너는 픽업·공지 일정이 빠진다. 던져서 캐시에 남지 않게 한다
      if (cards.length === 0) throw new Error("카드 목록이 비어 있음");
      const idx = cardIndex(cards);
      const estimated = new Set(
        [...timeline.future_char_banners, ...timeline.future_support_banners].filter((b) => b.is_estimated).map((b) => b.id),
      );
      // 픽업은 미래시 기준으로 시작하는 날 12:00에 바뀌고 끝나는 날 11:59:59에 닫힌다. 일본서버 배너 중에는
      // 13:00·21:00 시작이나 12:14 종료도 있어서 한국서버처럼 정오에 맞춘다
      const toBanner = (b: RawBanner, lane: Lane, paidOnly: boolean): CachedBanner => ({
        id: b.id,
        lane,
        startTs: noonTimestamp(dayFromTimestamp(b.start)),
        endTs: noonTimestamp(dayFromTimestamp(b.end)) - 1,
        start: dayFromTimestamp(b.start),
        end: dayFromTimestamp(b.end),
        pickups: (b.pickups ?? []).map(([id, rate, isNew]): [number, number, boolean] => [id, rate, isNew]),
        hasLineup: Object.keys(b.lineup ?? {}).length > 0,
        estimated: estimated.has(b.id),
        jpProjected: false,
        selectPickup: false,
        paidOnly,
        star3Up: !!b.rarityOdds && b.rarityOdds[0] > 30_000,
        // 일본 공식 공지 배너(936×228)가 gametora 한국 배너(512×188)보다 선명해서 먼저 쓴다. 글자는 일본어다
        art: official[b.id] ?? bannerArt(b.id),
        pickupNames: [],
        noticeFix: null,
      });
      // 유료 전용 특수 가챠만 일정에 넣는다. 나머지 특수 가챠는 정체를 알 수 없는 상설·월간 배너다
      const paid = special
        // 몇 년씩 열려 있는 상설 유료 가챠는 일정이 아니라서 뺀다
        .filter((b) => b.restriction === "premium" && b.end - b.start < 60 * 86_400)
        .map((b) => {
          const ids = Object.values(b.lineup).flat();
          const lane: Lane = ids.some((id) => idx.support.has(id)) && !ids.some((id) => idx.train.has(id)) ? "support" : "train";
          const banner = toBanner(b, lane, true);
          // 유료 전용 배너는 pickups가 비어 있어서, 골라 뽑는 ★3·SSR 목록(카드마다 0.1% 이상)을 픽업으로 본다
          if (banner.pickups.length === 0) {
            banner.pickups = Object.entries(b.lineup)
              .filter(([rate]) => Number(rate) >= 1000)
              .flatMap(([rate, ids]) =>
                ids.flatMap((id): [number, number, boolean][] => (idx.get(lane, id)?.rarity === 3 ? [[id, Number(rate), false]] : [])),
              );
          }
          return banner;
        });
      const std = [...charStd.map((b) => toBanner(b, "train", false)), ...supStd.map((b) => toBanner(b, "support", false))];
      markDebuts(std, [...charStd, ...supStd]);
      // 셀렉트 픽업 뽑기는 gametora 한국 가챠 목록에 없어서 한국판 master.mdb에서 뽑은 일정으로 넣는다 (lib/krMaster.ts)
      const known = new Set([...std, ...paid].map((b) => b.id));
      const selects = KR_MASTER.selectPickups
        .filter((s) => !known.has(s.id))
        .map((s): CachedBanner => ({ ...toBanner({ id: s.id, start: s.startTs, end: s.endTs - 1, lineup: {} }, s.lane, false), selectPickup: true }));
      const kr = [...std, ...paid, ...selects].filter(
        (b) => b.startTs < FAR_FUTURE,
      );
      const projected = jpProjection ? await jpProjectedBanners(strict, kr, toBanner, cards) : [];
      // gametora 한국 일정에 아직 없어 일본 날짜로 옮긴 배너도 공지가 나오면 공지 날짜를 따른다
      await applyNoticeSchedule(strict, [...kr, ...projected], idx);
      return [...kr, ...projected].sort((a, b) => a.startTs - b.startTs || a.id - b.id);
  },
  ["banners-v15"],
  // 일본서버 일정과 함께 한국시간 0시·6시·12시·18시에 새로 만든다
  { revalidate: REVALIDATE, tags: [JP_GACHA_TAG] },
  [] as CachedBanner[],
);

/**
 * 픽업이 아닌데 그 배너에서 처음 뽑기 풀(lineup)에 들어온 카드를 표시한다.
 * 원본 lineup은 커서 캐시에 두지 않고, 카드마다 처음 나온 배너 하나에만 ID를 남긴다
 */
function markDebuts(banners: CachedBanner[], raw: RawBanner[]): void {
  const lineups = new Map(raw.map((b) => [b.id, Object.values(b.lineup ?? {}).flat()]));
  const seen = { train: new Set<number>(), support: new Set<number>() };
  for (const b of [...banners].sort((x, y) => x.startTs - y.startTs || x.id - y.id)) {
    const picked = new Set(b.pickups.map(([id]) => id));
    const debuts: number[] = [];
    for (const id of lineups.get(b.id) ?? []) {
      if (seen[b.lane].has(id)) continue;
      seen[b.lane].add(id);
      if (!picked.has(id)) debuts.push(id);
    }
    if (debuts.length) b.debuts = debuts;
  }
}

/**
 * 한국 카페 월간 스케줄 공지와 시작일·종료일이 다른 배너를 공지 날짜로 고친다(공지가 공식 일정이다).
 * 공지를 못 읽거나 같은 픽업을 못 찾으면 그대로 둔다.
 */
async function applyNoticeSchedule(strict: boolean, banners: CachedBanner[], idx: ReturnType<typeof cardIndex>): Promise<void> {
  const notices = await part(strict, "카페 스케줄 공지", getNoticeSchedule, []);
  const byId = new Map(banners.map((b) => [b.id, b]));
  for (const fix of latestFixes(notices, banners, (lane, id) => idx.get(lane, id))) {
    const b = byId.get(fix.id);
    if (!b) continue;
    b.noticeFix = { prevStartTs: fix.prevStartTs, prevEndTs: fix.prevEndTs, url: fix.url };
    b.startTs = fix.startTs;
    b.endTs = fix.endTs;
    b.start = dayFromTimestamp(fix.startTs);
    b.end = dayFromTimestamp(fix.endTs);
  }
}

/**
 * 한국 일정의 마지막 배너보다 뒤에 오는 일본서버 배너를 +476일로 옮긴다. 이미지는 한국서버 것이 없어서 일본서버 배너를 쓴다.
 * 일본서버 일정은 gametora·umapyoi를 합친 목록(한국시간 0시·6시·12시·18시 갱신)을 쓰고, 그게 실패하면 gametora 자료만 쓴다.
 */
async function jpProjectedBanners(
  strict: boolean,
  kr: CachedBanner[],
  toBanner: (b: RawBanner, lane: Lane, paidOnly: boolean) => CachedBanner,
  cards: Card[],
): Promise<CachedBanner[]> {
  const gap = SERVER_GAP_DAYS * DAY_SEC;
  const known = new Set(kr.map((b) => b.id));
  const merged = await part(strict, "일본서버 가챠 통합 일정", getJpGacha, null);
  const jp: JpBanner[] =
    merged ??
    (
      await Promise.all(
        (["train", "support"] as const).map(async (lane) =>
          (await safe(`gametora 일본서버 ${lane} 배너`, () => loadFresh<RawBanner[]>(lane === "train" ? "gacha/char-standard" : "gacha/support-standard"), [])).map(
            (b): JpBanner => ({ ...b, lane, select: false, officialArt: null, sources: ["gametora"], dateConflict: false, unmatchedPickups: [], officialPickups: [] }),
          ),
        ),
      )
    ).flat();
  // 공식 공지로 종료일이 늦춰졌으면 그 날짜를 쓴다
  const ends = await part(strict, "일본 공지 일정 변경(가챠)", getExtendedGachaEnds, {} as Record<number, number>);
  const lastKr = (lane: Lane) => Math.max(0, ...kr.filter((b) => b.lane === lane && !b.paidOnly).map((b) => b.startTs));
  const last = { train: lastKr("train"), support: lastKr("support") };
  return jp
    .filter((b) => !known.has(b.id) && b.start + gap > last[b.lane] && b.start < FAR_FUTURE)
    .map((b) => (ends[b.id] > b.end ? { ...b, end: ends[b.id] } : b))
    .map((b) => ({
      ...toBanner({ ...b, start: b.start + gap, end: b.end + gap }, b.lane, false),
      estimated: true,
      jpProjected: true,
      endUndecided: isEndUndecided(b.id, b.end),
      selectPickup: b.select,
      // 일본 공식 공지 이미지(936×228)가 gametora 게임 내 배너(512×188)보다 선명해서 먼저 쓴다
      art: b.officialArt ?? (b.sources.includes("gametora") ? jpBannerArt(b.id) : null),
      // 한국어 이름은 같은 캐릭터의 기존 카드 → 나무위키 표기 순으로 찾고, 없으면 일본어 그대로
      pickupNames: b.unmatchedPickups.map((p): PickupName => ({
        lane: b.lane,
        rarity: p.rarity,
        title: p.title,
        name: fixKo(p.nameKo) || namuCharName(p.name) || p.name,
        nameJp: p.name,
        isNew: p.isNew,
        id: p.id ?? null,
        charId: p.charId ?? null,
        href: `/characters/${p.id !== undefined ? `${b.lane === "train" ? "t" : "s"}${p.id}` : pendingSlug(b.id, p.slot ?? 0)}`,
        art: p.charId !== undefined ? charArt(cards, p.charId, b.lane) : null,
      })),
    }));
}

/** 같은 캐릭터의 가장 최근 카드 그림. 같은 종류(육성·서포트)를 먼저 찾는다 */
function charArt(cards: Card[], charId: number, lane: Lane): string | null {
  const mine = cards.filter((c) => c.charId === charId).sort((a, b) => (b.releaseJp ?? 0) - (a.releaseJp ?? 0));
  return (mine.find((c) => c.lane === lane) ?? mine[0])?.art ?? null;
}

// ── 준비 중 카드 ──────────────────────────────────────

/** 일본 공식 공지에만 있고 gametora 카드 자료가 아직 없는 새 카드. 도감·상세에 기본 틀로 보여 준다 */
export type PendingCard = PickupName & {
  /** 처음 나오는 픽업 (한국 예상 일정) */
  bannerId: number;
  start: number;
  end: number;
  startTs: number;
  endTs: number;
  /** 픽업 종료일이 아직 정해지지 않음 */
  endUndecided?: boolean;
  bannerArt: string | null;
};

export async function getPendingCards(cards?: Card[]): Promise<PendingCard[]> {
  const banners = await getBanners(cards, { jpProjection: true });
  const out = new Map<string, PendingCard>();
  for (const b of banners) {
    for (const p of b.pickupNames) {
      if (!out.has(p.href)) out.set(p.href, { ...p, bannerId: b.id, start: b.start, end: b.end, startTs: b.startTs, endTs: b.endTs, endUndecided: b.endUndecided, bannerArt: b.art });
    }
  }
  return [...out.values()];
}

/**
 * 임시 주소(p<배너>-<순번>)가 가리키는 카드 ID. 공지 픽업 이름을 gametora 카드나 umapyoi 상세에서 찾았으면 그 ID,
 * 아직 모르면 null. 일본 가챠 일정을 못 읽으면 null
 */
export async function resolvePendingSlug(slug: string): Promise<{ lane: Lane; id: number } | null> {
  const parsed = parsePendingSlug(slug);
  if (!parsed) return null;
  const jp = await safe("일본서버 가챠 통합 일정", getJpGacha, [] as JpBanner[]);
  const banner = jp.find((b) => b.id === parsed.bannerId);
  const pickup = banner?.officialPickups.find((p) => p.slot === parsed.slot);
  return banner && pickup?.id !== undefined ? { lane: banner.lane, id: pickup.id } : null;
}
