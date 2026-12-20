// gametora 데이터를 가져와 화면에서 쓰는 모양으로 바꾼다.
// 파일 이름에 해시가 붙어 있어서 manifest로 현재 파일을 찾는다. 날짜는 모두 한국(카카오) 서버 기준이다.
import "server-only";
import { isEndUndecided } from "./gachaEnd";
import { movedEvents, type EventPeriod, type NoticeEvent } from "./scheduleNotices";
import { getExtendedGachaEnds, scheduleNews } from "./scheduleNotices.server";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { bannerArt, EDITION_BANNER, jpBannerArt, outfitArt, storyEventArt, supportArt, supportFullArt } from "./art";
import { DAILY_REFRESH_SECONDS, DAILY_REFRESH_TAG } from "./cacheTags";
import { dayFromTimestamp, noonTimestamp, SERVER_GAP_DAYS } from "./dates";
import { fetchJson, logFailure } from "./fetchJson";
import { fixKo, stripBrackets } from "./koName";
import { namuCardTitle, namuCharName, realKo, voiceNameKo } from "./namuKo";
import { storyNameKo } from "./storyNameKo";
import { plannerEditions, type PlannerEdition, type PlannerEditionKind } from "./plannerEventSchedule";
import { fetchPlannerModules } from "./plannerSource";
import { parsePendingSlug, pendingSlug, type JpBanner } from "./jpGacha";
import { getJpGacha, getOfficialBannerArt, JP_GACHA_TAG } from "./jpGacha.server";
import { scheduleFixes } from "./krSchedule";
import { getNoticeSchedule } from "./krSchedule.server";
import sheetRewards from "./data/sheetRewards.json";
import eventBanners from "./data/eventBanners.json";

const BASE = "https://gametora.com/data";
const REVALIDATE = 21_600; // GameTora 6시간
const PLANNER_REVALIDATE = DAILY_REFRESH_SECONDS;

type Manifest = Record<string, string>;

async function manifest(): Promise<Manifest> {
  return fetchJson<Manifest>(`${BASE}/manifests/umamusume.json`, REVALIDATE);
}

/** 현재 해시가 붙은 데이터 파일 주소 */
export async function dataUrl(key: string): Promise<string> {
  const m = await manifest();
  const hash = m[key];
  if (!hash) throw new Error(`manifest에 ${key} 없음`);
  return `${BASE}/umamusume/${key}.${hash}.json`;
}

export async function load<T>(key: string): Promise<T> {
  return fetchJson<T>(await dataUrl(key), REVALIDATE);
}

// 원본 파일(수백 KB)을 데이터 캐시에 두면 페이지를 그릴 때마다 통째로 읽어 Vercel Runtime Cache 읽기 한도를 넘긴다.
// 카드·배너는 원본을 캐시 없이 받아 화면에 필요한 만큼 줄인 결과만 unstable_cache에 둔다
async function loadFresh<T>(key: string): Promise<T> {
  const m = await fetch(`${BASE}/manifests/umamusume.json`, { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error(`gametora manifest ${r.status}`);
    return r.json() as Promise<Manifest>;
  });
  if (!m[key]) throw new Error(`manifest에 ${key} 없음`);
  const res = await fetch(`${BASE}/umamusume/${key}.${m[key]}.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`gametora ${key} ${res.status}`);
  return res.json() as Promise<T>;
}

/** 실패하면 fallback을 돌려주고 서버 로그에 남긴다 */
async function safe<T>(what: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    logFailure(what, err);
    return fallback;
  }
}

// ── 카드 ─────────────────────────────────────────────

export type Lane = "train" | "support";
export type SupportType = "speed" | "stamina" | "power" | "guts" | "intelligence" | "friend" | "group";

export type Card = {
  lane: Lane;
  id: number;
  charId: number;
  name: string;
  /** 대괄호를 뗀 의상·카드 제목 */
  title: string;
  /** 육성은 초기 ★(1–3), 서포트는 1 R · 2 SR · 3 SSR */
  rarity: number;
  art: string;
  /** 한국서버 출시일(일 번호). 아직이면 null */
  releaseKr: number | null;
  /** 일본서버 출시일(일 번호) */
  releaseJp: number | null;
  obtained: string;
  supportType?: SupportType;
  /** 육성만: 잔디·더트·단거리·마일·중거리·장거리·도주·선행·선입·추입 */
  aptitude?: string[];
  urlName: string;
};

type RawCharacterCard = {
  card_id: number;
  char_id: number;
  rarity: number;
  name_ko?: string;
  name_jp?: string;
  title_ko?: string;
  title_jp?: string;
  release?: string;
  release_ko?: string;
  obtained: string;
  aptitude?: string[];
  url_name: string;
};

type RawSupportCard = {
  support_id: number;
  char_id: number;
  rarity: number;
  name_ko?: string;
  name_jp?: string;
  title_ko?: string;
  title_ja?: string;
  release?: string;
  release_ko?: string;
  obtained: string;
  type: SupportType;
  url_name: string;
};

const SUPPORT_RARITY = ["", "R", "SR", "SSR"];

const dayFromIso = (iso?: string) => (iso ? Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000) : null);

/** 카드 목록. 원본 두 파일(약 830KB) 대신 줄인 목록(약 260KB)만 캐시하고, 한 요청 안에서는 한 번만 읽는다 */
export const getCards = cache((): Promise<Card[]> => safe("gametora 카드", cardsCore, []));

const cardsCore = unstable_cache(
    async () => {
      const [chars, supports] = await Promise.all([
        loadFresh<RawCharacterCard[]>("character-cards"),
        loadFresh<RawSupportCard[]>("support-cards"),
      ]);
      // 한국어가 없는 미출시 카드는 나무위키 표기로 채운다
      const train = chars.map((c): Card => {
        const name = fixKo(c.name_ko) || namuCharName(c.name_jp) || c.name_jp || String(c.card_id);
        return {
          lane: "train",
          id: c.card_id,
          charId: c.char_id,
          name,
          title: stripBrackets(fixKo(realKo(c.title_ko, c.title_jp)) || namuCardTitle(name, "t", c.title_jp, c.release) || c.title_jp),
          rarity: c.rarity,
          art: outfitArt(c.char_id, c.card_id),
          releaseKr: dayFromIso(c.release_ko),
          releaseJp: dayFromIso(c.release),
          obtained: c.obtained,
          aptitude: c.aptitude,
          urlName: c.url_name,
        };
      });
      const support = supports.map((s): Card => {
        const name = fixKo(s.name_ko) || namuCharName(s.name_jp) || s.name_jp || String(s.support_id);
        return {
          lane: "support",
          id: s.support_id,
          charId: s.char_id,
          name,
          title: stripBrackets(fixKo(realKo(s.title_ko, s.title_ja)) || namuCardTitle(name, SUPPORT_RARITY[s.rarity], s.title_ja, s.release) || s.title_ja),
          rarity: s.rarity,
          art: supportArt(s.support_id, !!s.release_ko),
          releaseKr: dayFromIso(s.release_ko),
          releaseJp: dayFromIso(s.release),
          obtained: s.obtained,
          supportType: s.type,
          urlName: s.url_name,
        };
      });
      // 한국서버 미출시 카드도 gametora에 큰 일러스트가 먼저 올라오는 경우가 많아서, 있으면 그걸 쓴다.
      // 아직 없는 최신 카드는 gametora 전체 일러스트(300×400), 그마저 없으면 작은 그림
      const unreleased = support.filter((c) => c.releaseKr === null);
      const found = await existingImages(unreleased.flatMap((c) => [supportArt(c.id, true), supportFullArt(c.id)]));
      for (const c of unreleased) {
        c.art = [supportArt(c.id, true), supportFullArt(c.id)].find((u) => found.has(u)) ?? c.art;
      }
      return [...train, ...support];
    },
  ["cards-v4"],
  // 새 카드가 배너 일정(0시·6시·12시·18시 갱신)과 같은 때 들어오도록 같은 태그로 비운다.
  // 따로 갱신되면 배너는 새 카드 ID를 가리키는데 카드 목록에는 없어 픽업이 잠깐 비어 보인다
  { revalidate: REVALIDATE, tags: [JP_GACHA_TAG] },
);

export function cardIndex(cards: Card[]) {
  const train = new Map<number, Card>();
  const support = new Map<number, Card>();
  for (const c of cards) (c.lane === "train" ? train : support).set(c.id, c);
  return { train, support, get: (lane: Lane, id: number) => (lane === "train" ? train : support).get(id) };
}

// ── 한국서버 출시 예상일 ──────────────────────────────

type RawPredicted = Record<"char_cards" | "support_cards", Record<string, { release_date: string; banner_id?: number }>>;

/** gametora가 일본서버 일정으로 계산한 한국서버 출시 예상일. 키는 "train:카드 ID" */
export async function getPredictedReleases(): Promise<Map<string, number>> {
  return safe(
    "gametora 출시 예상일",
    async () => {
      const raw = await load<RawPredicted>("ko/foresight/predicted_releases");
      const map = new Map<string, number>();
      for (const [lane, key] of [["train", "char_cards"], ["support", "support_cards"]] as const) {
        for (const [id, p] of Object.entries(raw[key] ?? {})) {
          const day = dayFromIso(p.release_date);
          if (day !== null) map.set(`${lane}:${id}`, day);
        }
      }
      return map;
    },
    new Map(),
  );
}

// ── 캐릭터 (생일) ─────────────────────────────────────

export type Character = {
  charId: number;
  name: string;
  birthMonth: number;
  birthDay: number;
  /** 한국서버에서 육성할 수 있는 캐릭터 */
  playableKr: boolean;
  color: string;
  /** 바스트·웨이스트·힙 (cm) */
  threeSizes: { b: number; w: number; h: number } | null;
  /** 담당 성우. 한국어 이름이 없으면 일본어 */
  voice: string | null;
};

type RawCharacter = {
  char_id: number;
  name_ko?: string;
  name_ja?: string;
  birth_month?: number;
  birth_day?: number;
  playable_ko?: boolean;
  color_main?: string;
  three_sizes?: { b: number; w: number; h: number };
  va_ko?: string;
  va_ja?: string;
};

export async function getCharacters(): Promise<Character[]> {
  return safe(
    "gametora 캐릭터",
    async () => {
      const raw = await load<RawCharacter[]>("characters");
      return raw
        .filter((c) => c.birth_month && c.birth_day)
        .map((c) => ({
          charId: c.char_id,
          name: fixKo(c.name_ko) || namuCharName(c.name_ja) || c.name_ja || String(c.char_id),
          birthMonth: c.birth_month as number,
          birthDay: c.birth_day as number,
          playableKr: !!c.playable_ko,
          color: c.color_main ?? "#888888",
          threeSizes: c.three_sizes ?? null,
          voice: c.va_ko || voiceNameKo(c.va_ja) || c.va_ja || null,
        }));
    },
    [],
  );
}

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
async function existingImages(urls: string[]): Promise<Set<string>> {
  if (urls.length === 0) return new Set();
  try {
    return new Set(await checkImages([...new Set(urls)].sort()));
  } catch (e) {
    logFailure("gametora 이미지 확인", e);
    return new Set();
  }
}

const OFFICIAL_IMG = "https://prd-info-umamusume.akamaized.net/";

/** 날짜가 정해지지 않은 자리표시 배너(2099년 등)를 거른다 */
const FAR_FUTURE = Date.UTC(2035, 0, 1) / 1000;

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
const bannerList = cache((jpProjection: boolean) => safe("gametora 가챠 배너", () => bannerCore(jpProjection), [] as CachedBanner[]));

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

const bannerCore = unstable_cache(
  async (jpProjection: boolean): Promise<CachedBanner[]> => {
      const [charStd, supStd, special, timeline, cards, official] = await Promise.all([
        loadFresh<RawBanner[]>("ko/gacha/char-standard"),
        loadFresh<RawBanner[]>("ko/gacha/support-standard"),
        safe("gametora 특수 가챠", () => loadFresh<RawBanner[]>("ko/gacha/special"), []),
        safe("gametora 미래 일정", () => loadFresh<RawTimeline>("ko/foresight/timeline"), {
          future_char_banners: [],
          future_support_banners: [],
        }),
        getCards(),
        safe("일본 공식 배너 이미지", getOfficialBannerArt, {} as Record<number, string>),
      ]);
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
      const kr = [...std, ...paid].filter(
        (b) => b.startTs < FAR_FUTURE,
      );
      await applyNoticeSchedule(kr, idx);
      const projected = jpProjection ? await jpProjectedBanners(kr, toBanner, cards) : [];
      const all = [...kr, ...projected].sort((a, b) => a.startTs - b.startTs || a.id - b.id);
      const now = Date.now() / 1000;
      // gametora 이미지만 아직 안 올라왔을 수 있다 (공식 공지 이미지는 이미 공개된 것)
      const upcoming = all.filter((b) => b.startTs > now && b.art && !b.art.startsWith(OFFICIAL_IMG));
      const found = await existingImages(upcoming.map((b) => b.art as string));
      for (const b of upcoming) if (!found.has(b.art as string)) b.art = null;
      return all;
  },
  ["banners-v11"],
  // 일본서버 일정과 함께 한국시간 0시·6시·12시·18시에 새로 만든다
  { revalidate: REVALIDATE, tags: [JP_GACHA_TAG] },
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
async function applyNoticeSchedule(kr: CachedBanner[], idx: ReturnType<typeof cardIndex>): Promise<void> {
  const notices = await safe("카페 스케줄 공지", getNoticeSchedule, []);
  const byId = new Map(kr.map((b) => [b.id, b]));
  for (const { gachas, url } of notices) {
    for (const fix of scheduleFixes(gachas, kr, (lane, id) => idx.get(lane, id))) {
      const b = byId.get(fix.id);
      if (!b || b.noticeFix) continue;
      b.noticeFix = { prevStartTs: fix.prevStartTs, prevEndTs: fix.prevEndTs, url };
      b.startTs = fix.startTs;
      b.endTs = fix.endTs;
      b.start = dayFromTimestamp(fix.startTs);
      b.end = dayFromTimestamp(fix.endTs);
    }
  }
}

/**
 * 한국 일정의 마지막 배너보다 뒤에 오는 일본서버 배너를 +476일로 옮긴다. 이미지는 한국서버 것이 없어서 일본서버 배너를 쓴다.
 * 일본서버 일정은 gametora·umapyoi를 합친 목록(한국시간 0시·6시·12시·18시 갱신)을 쓰고, 그게 실패하면 gametora 자료만 쓴다.
 */
async function jpProjectedBanners(
  kr: CachedBanner[],
  toBanner: (b: RawBanner, lane: Lane, paidOnly: boolean) => CachedBanner,
  cards: Card[],
): Promise<CachedBanner[]> {
  const gap = SERVER_GAP_DAYS * 86_400;
  const known = new Set(kr.map((b) => b.id));
  const merged = await safe("일본서버 가챠 통합 일정", getJpGacha, null);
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
  const ends = await safe("일본 공지 일정 변경(가챠)", getExtendedGachaEnds, {} as Record<number, number>);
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

// ── 이벤트 ────────────────────────────────────────────

export type EventKind = "story" | "cm" | "loh" | "legend" | PlannerEditionKind;

export type GameEvent = {
  kind: EventKind;
  id: string;
  name: string;
  /** 스토리 이벤트 ID에 대응하는 원본 배너 */
  art?: string;
  /** 일본서버 공지의 개최 배너(936×228). 스토리 이벤트 외 종류 */
  banner?: string;
  start: number;
  end: number;
  startTs: number;
  endTs: number;
  /** 경기 조건 (잔디 2400m, 도쿄). 챔미·리오히는 코스와 날씨 같은 세부 조건까지 */
  race?: { ground: "잔디" | "더트"; distance: number; track?: string } & Partial<RaceConditions>;
  /** 스토리 이벤트: 보너스 육성 카드, 보상 서포트 카드 */
  bonusCards?: Card[];
  rewardSupports?: Card[];
  /** 레전드 레이스: 상대 레전드 카드 */
  rivals?: Card[];
  /** 레전드 레이스: 상대마다 열리는 날 */
  raceStarts?: number[];
  /** 한국서버 일정이 아직 없어 일본서버 날짜 +476일로 잡은 이벤트 */
  estimated?: boolean;
};

export const EVENT_KIND_NAME: Record<EventKind, string> = {
  story: "스토리 이벤트",
  cm: "챔피언스 미팅",
  loh: "리그 오브 히어로즈",
  legend: "레전드 레이스",
  research: "인자연구",
  exam: "트레이너 기능시험",
  masters: "마스터즈 챌린지",
};

/** 상세 페이지(/events/[id])가 있는 종류 */
export function hasEventDetail(kind: EventKind): boolean {
  return kind === "cm" || kind === "loh" || kind === "legend" || kind === "masters";
}

const EDITION_NAME: Record<PlannerEditionKind, string> = {
  research: "아그네스 타키온의 인자연구",
  exam: "트레이너 기능시험",
  masters: "마스터즈 챌린지",
};
// 시트 회차 이름의 시나리오 부제(「마스터즈 챌린지 06」- 무인도 → 무인도)
const EDITION_SUBTITLE = new Map(
  sheetRewards.rows.flatMap((r) => {
    const sub = r.category !== "research" && "edition" in r ? r.name.split("」")[1]?.replace(/^\s*-\s*/, "").trim() : "";
    return sub ? [[`${r.category}-${(r as { edition: number }).edition}`, sub] as const] : [];
  }),
);

/** uma.guide 플래너의 일본서버 회차 일정. 실패하면 빈 목록 */
const getPlannerEditions = unstable_cache(
  () => safe("uma.guide 인자연구·기능시험·마스터즈 일정", async () => {
    const { app, source } = await fetchPlannerModules();
    return plannerEditions(app, source);
  }, [] as PlannerEdition[]),
  ["planner-editions-v2"],
  { revalidate: PLANNER_REVALIDATE, tags: [DAILY_REFRESH_TAG] },
);

const TRACK_NAME: Record<number, string> = {
  10001: "삿포로", 10002: "하코다테", 10003: "니가타", 10004: "후쿠시마", 10005: "나카야마",
  10006: "도쿄", 10007: "주쿄", 10008: "교토", 10009: "한신", 10010: "고쿠라",
  10101: "오이", 10103: "가와사키", 10104: "후나바시", 10105: "모리오카", 10201: "롱샹", 10202: "산타아니타",
};

type RawRace = {
  ground: number;
  distance: number;
  track: number;
  course_set?: number;
  season?: number;
  weather?: number;
  condition?: number;
  time?: number;
};

/** 챔미·리오히 경기의 세부 조건. 날씨·마장 상태가 0이면 고정되지 않은 것 */
export type RaceConditions = {
  courseSet: number;
  season: number;
  weather: number;
  condition: number;
  time: number;
};

const conditions = (r: RawRace): Partial<RaceConditions> =>
  r.course_set
    ? { courseSet: r.course_set, season: r.season ?? 0, weather: r.weather ?? 0, condition: r.condition ?? 0, time: r.time ?? 0 }
    : {};
type RawCm = { id: number; name: string; start: number; end: number; race: RawRace };
type RawLoh = { id: number; start: number; end: number; race: RawRace };
type RawLegend = {
  name_ja: string;
  start: number;
  end: number;
  distance: number;
  ground: number;
  races: { id: number; card_id: number; start: number; end: number }[];
};
type RawStory = {
  id: number;
  name_ko?: string;
  name_ja?: string;
  start_ko?: number;
  end_ko?: number;
  start_ja?: number;
  end_ja?: number;
  bonus_chars?: { card_id: number; char_id: number }[];
  event_support_ids?: number[];
};
type RawRaceName = { name_ja: string; name_ko?: string };

const ground = (g: number) => (g === 2 ? "더트" : "잔디") as "잔디" | "더트";

/** 일정이 바뀐 일본서버 이벤트를 찾을 때 쓰는 이름표 */
const eventKey = {
  cm: (e: RawCm) => `cm-${e.id}`,
  loh: (e: RawLoh) => `loh-${e.id}`,
  legend: (e: { races: { id: number }[] }) => `legend-${e.races[0]?.id}`,
  story: (e: RawStory) => `story-${e.id}`,
};
const NOTICE_EDITION: Record<PlannerEditionKind, string> = { masters: "マスターズチャレンジ", research: "アグネスタキオンの因子研究", exam: "トレーナー技能試験" };
/** 끝난 지 이만큼 지난 이벤트는 바뀐 일정을 찾지 않는다 */
const MOVED_KEEP_SEC = 60 * 86_400;

/** 일본 공식 공지에서 일정이 바뀐 이벤트 (이벤트 이름표 → 일본서버의 새 기간) */
const getMovedEvents = unstable_cache(
  async (): Promise<Record<string, EventPeriod>> => {
    const [cm, loh, legend, story, chars, editions, news] = await Promise.all([
      loadFresh<RawCm[]>("events/champions-meeting"),
      loadFresh<RawLoh[]>("events/league-of-heroes"),
      loadFresh<RawLegend[]>("events/legend-race"),
      loadFresh<RawStory[]>("events/story-events"),
      loadFresh<{ char_id: number; name_ja?: string }[]>("characters"),
      getPlannerEditions(),
      scheduleNews(),
    ]);
    const names = new Map(chars.map((c) => [c.char_id, c.name_ja]));
    const since = Date.now() / 1000 - MOVED_KEEP_SEC;
    const events: NoticeEvent[] = [
      ...cm.map((e): NoticeEvent => ({ key: eventKey.cm(e), kind: "cm", start: e.start, end: e.end, name: `チャンピオンズミーティング${e.name}` })),
      ...loh.map((e): NoticeEvent => ({ key: eventKey.loh(e), kind: "loh", start: e.start, end: e.end, name: "リーグオブヒーローズ" })),
      ...legend
        // 상대 이름을 하나라도 모르면 다른 회차와 헷갈릴 수 있어 뺀다
        .filter((e) => e.races.length > 0 && e.races.every((r) => names.get(Math.floor(r.card_id / 100))))
        .map((e): NoticeEvent => ({
          key: eventKey.legend(e),
          kind: "legend",
          start: e.start,
          end: e.end,
          name: null,
          races: e.races.map((r) => ({ name: names.get(Math.floor(r.card_id / 100))!, start: r.start, end: r.end })),
        })),
      ...story.flatMap((e): NoticeEvent[] => (e.start_ja && e.end_ja && e.name_ja ? [{ key: eventKey.story(e), kind: "story", start: e.start_ja, end: e.end_ja, name: e.name_ja }] : [])),
      ...editions.map((e): NoticeEvent => ({ key: `${e.kind}-${e.id}`, kind: e.kind, start: e.start, end: e.end, name: NOTICE_EDITION[e.kind] })),
    ];
    return movedEvents(news, events.filter((e) => e.end > since));
  },
  ["jp-moved-events-v1"],
  { revalidate: DAILY_REFRESH_SECONDS, tags: [JP_GACHA_TAG] },
);
const movedPeriods = () => safe("일본 공지 일정 변경(이벤트)", getMovedEvents, {} as Record<string, EventPeriod>);
const moveLegend = <T extends RawLegend>(e: T, p: EventPeriod | undefined): T =>
  p ? { ...e, start: p.start, end: p.end, races: e.races.map((r, i) => ({ ...r, ...p.races?.[i] })) } : e;

export async function getEvents(cards?: Card[]): Promise<GameEvent[]> {
  const list = cards ?? (await getCards());
  const idx = cardIndex(list);
  const [cmKo, lohKo, legendKo, cmJp0, lohJp0, legendJp0, story0, races, editions0, moved] = await Promise.all([
    safe("gametora 챔피언스 미팅", () => load<RawCm[]>("ko/events/champions-meeting"), []),
    safe("gametora 리그 오브 히어로즈", () => load<RawLoh[]>("ko/events/league-of-heroes"), []),
    safe("gametora 레전드 레이스", () => load<RawLegend[]>("ko/events/legend-race"), []),
    safe("gametora 챔피언스 미팅(일본)", () => load<RawCm[]>("events/champions-meeting"), []),
    safe("gametora 리그 오브 히어로즈(일본)", () => load<RawLoh[]>("events/league-of-heroes"), []),
    safe("gametora 레전드 레이스(일본)", () => load<RawLegend[]>("events/legend-race"), []),
    safe("gametora 스토리 이벤트", () => load<RawStory[]>("events/story-events"), []),
    safe("gametora 경주 이름", () => load<RawRaceName[]>("races"), []),
    getPlannerEditions(),
    movedPeriods(),
  ]);
  // 일본 공식 공지로 바뀐 일정을 먼저 맞춘다 (한국 날짜가 정해진 이벤트에는 영향이 없다)
  const move = <T extends { start: number; end: number }>(e: T, key: string): T => (moved[key] ? { ...e, start: moved[key].start, end: moved[key].end } : e);
  const cmJp = cmJp0.map((e) => move(e, eventKey.cm(e)));
  const lohJp = lohJp0.map((e) => move(e, eventKey.loh(e)));
  const legendJp = legendJp0.map((e) => moveLegend(e, moved[eventKey.legend(e)]));
  const story = story0.map((e) => (moved[eventKey.story(e)] ? { ...e, start_ja: moved[eventKey.story(e)].start, end_ja: moved[eventKey.story(e)].end } : e));
  const editions = editions0.map((e) => move(e, `${e.kind}-${e.id}`));
  // 한국 파일에 아직 없는 일본서버 이벤트는 +476일로 옮겨 붙인다. ID는 두 서버가 같다
  const GAP = SERVER_GAP_DAYS * 86_400;
  const shift = <T extends { start: number; end: number }>(e: T): T & { estimated: true } => ({ ...e, start: e.start + GAP, end: e.end + GAP, estimated: true });
  const shiftLegend = (e: RawLegend) => ({ ...shift(e), races: e.races.map((r) => ({ ...r, start: r.start + GAP, end: r.end + GAP })) });
  const cmIds = new Set(cmKo.map((e) => e.id));
  const lohIds = new Set(lohKo.map((e) => e.id));
  const legendIds = new Set(legendKo.flatMap((e) => e.races.map((r) => r.id)));
  const cm: (RawCm & { estimated?: boolean })[] = [...cmKo, ...cmJp.filter((e) => !cmIds.has(e.id)).map(shift)];
  const loh: (RawLoh & { estimated?: boolean })[] = [...lohKo, ...lohJp.filter((e) => !lohIds.has(e.id)).map(shift)];
  const legend: (RawLegend & { estimated?: boolean })[] = [
    ...legendKo,
    ...legendJp.filter((e) => !e.races.some((r) => legendIds.has(r.id))).map(shiftLegend),
  ];
  const raceKo = new Map(races.map((r) => [r.name_ja, r.name_ko]));
  const base = (startTs: number, endTs: number, estimated?: boolean) => ({
    startTs,
    endTs,
    start: dayFromTimestamp(startTs),
    end: dayFromTimestamp(endTs),
    ...(estimated ? { estimated } : {}),
  });
  const events: GameEvent[] = [
    ...cm.map(
      (e): GameEvent => ({
        kind: "cm",
        id: `cm-${e.id}`,
        name: e.name,
        ...base(e.start, e.end, e.estimated),
        race: { ground: ground(e.race.ground), distance: e.race.distance, track: TRACK_NAME[e.race.track], ...conditions(e.race) },
      }),
    ),
    ...loh.map(
      (e): GameEvent => ({
        kind: "loh",
        id: `loh-${e.id}`,
        name: `리그 오브 히어로즈 #${e.id}`,
        ...base(e.start, e.end, e.estimated),
        race: { ground: ground(e.race.ground), distance: e.race.distance, track: TRACK_NAME[e.race.track], ...conditions(e.race) },
      }),
    ),
    ...legend.map(
      (e, i): GameEvent => ({
        kind: "legend",
        id: `legend-${e.races[0]?.id ?? i}`,
        name: fixKo(raceKo.get(e.name_ja)) || e.name_ja,
        ...base(e.start, e.end, e.estimated),
        race: { ground: ground(e.ground), distance: e.distance },
        // 레전드 전용 의상 ID(104150 등)는 카드 목록에 없다. 그림을 대조해 보면 모두 첫 이격(…02) 의상이라 그 카드로 대신한다
        rivals: e.races.flatMap((r) => {
          const charId = Math.floor(r.card_id / 100);
          const alt = r.card_id % 100 !== 1 ? idx.train.get(charId * 100 + 2) : undefined;
          const c = idx.train.get(r.card_id) ?? alt ?? idx.train.get(charId * 100 + 1) ?? list.find((x) => x.lane === "train" && x.charId === charId);
          return c ? [c] : [];
        }),
        raceStarts: e.races.map((r) => dayFromTimestamp(r.start)),
      }),
    ),
    ...story
      .filter((e) => (e.start_ko && e.end_ko) || (e.start_ja && e.end_ja))
      .map(
        (e): GameEvent => ({
          kind: "story",
          id: `story-${e.id}`,
          name: storyNameKo(e) || String(e.id),
          art: storyEventArt(e.id),
          ...(e.start_ko && e.end_ko
            ? base(e.start_ko, e.end_ko)
            : base((e.start_ja as number) + GAP, (e.end_ja as number) + GAP, true)),
          bonusCards: (e.bonus_chars ?? []).flatMap((b) => {
            const c = b.card_id ? idx.train.get(b.card_id) : undefined;
            return c ? [c] : [];
          }),
          rewardSupports: (e.event_support_ids ?? []).flatMap((id) => {
            const c = idx.support.get(id);
            return c ? [c] : [];
          }),
        }),
      ),
    // 한국서버 일정 자료가 없어 모두 일본서버 날짜 +476일로 잡는다
    ...editions.map((e): GameEvent => {
      const sub = EDITION_SUBTITLE.get(`${e.kind}-${e.id}`);
      return {
        kind: e.kind,
        id: `${e.kind}-${e.id}`,
        name: `${EDITION_NAME[e.kind]} ${String(e.id).padStart(2, "0")}${sub ? ` - ${sub}` : ""}`,
        ...base(e.start + GAP, e.end + GAP, true),
      };
    }),
  ];
  const banners: Record<string, string> = eventBanners.banners;
  return events
    .filter((e) => e.startTs < FAR_FUTURE)
    .map((e) => {
      const banner = e.kind === "story" ? undefined : e.kind in EDITION_BANNER ? EDITION_BANNER[e.kind as PlannerEditionKind] : banners[e.id];
      return banner ? { ...e, banner } : e;
    })
    .sort((a, b) => a.startTs - b.startTs);
}

// ── 코스 ─────────────────────────────────────────────

type Span = { start: number; end: number };

/** gametora racetracks의 코스 하나. 거리는 모두 출발점에서 잰 미터 */
export type Course = {
  id: number;
  length: number;
  /** 1 단거리, 2 마일, 3 중거리, 4 장거리 */
  distance: number;
  /** 1 우회전, 2 좌회전, 4 직선 */
  turn: number;
  /** 1 구분 없음, 2 내회전, 3 외회전, 4 외→내 */
  inout: number;
  /** 기준 스탯. 1 스피드 … 5 지능 */
  statThresholds: number[];
  corners: (Span & { number: number })[];
  /** frontType 1 홈 직선, 2 백 직선 */
  straights: (Span & { frontType: number })[];
  /** slope는 1/10000 % 단위. 양수가 오르막 */
  slopes: (Span & { slope: number })[];
  /** 0 초반, 1 중반, 2 종반, 3 라스트 스퍼트 */
  phases: (Span & { id: number })[];
  laps: (Span & { lap: number })[];
  positionKeepEnd: number;
  spurtStart?: { meters: number };
};

const getCourses = unstable_cache(
  () =>
    safe("gametora 경기장 코스", async () => {
      const tracks = await load<{ courses: Course[] }[]>("racetracks");
      return tracks.flatMap((t) =>
        t.courses.map((c) => ({
          id: c.id,
          length: c.length,
          distance: c.distance,
          turn: c.turn,
          inout: c.inout,
          statThresholds: c.statThresholds ?? [],
          corners: c.corners ?? [],
          straights: c.straights ?? [],
          slopes: c.slopes ?? [],
          phases: c.phases ?? [],
          laps: c.laps ?? [],
          positionKeepEnd: c.positionKeepEnd,
          spurtStart: c.spurtStart ? { meters: c.spurtStart.meters } : undefined,
        })),
      );
    }, [] as Course[]),
  ["racetracks-v4"],
  { revalidate: REVALIDATE },
);

export async function getCourse(id: number): Promise<Course | undefined> {
  return (await getCourses()).find((c) => c.id === id);
}

// ── 레전드 레이스 상세 ────────────────────────────────

export type LegendRival = { card?: Card; startTs: number; endTs: number; start: number; end: number; /** 스피드·스태미나·파워·근성·지능 */ stats: number[] };

type RawLegendFull = Omit<RawLegend, "races"> & {
  races: { id: number; card_id: number; start: number; end: number; boss_stats?: number[] }[];
};

/** 레전드 레이스 상대별 기간과 능력치. id는 첫 상대의 레이스 ID */
export async function getLegendRivals(raceId: number): Promise<LegendRival[] | undefined> {
  const [ko, jp, cards] = await Promise.all([
    safe("gametora 레전드 레이스", () => load<RawLegendFull[]>("ko/events/legend-race"), []),
    safe("gametora 레전드 레이스(일본)", () => load<RawLegendFull[]>("events/legend-race"), []),
    getCards(),
  ]);
  const koEvent = ko.find((e) => e.races[0]?.id === raceId);
  const found = jp.find((e) => e.races.some((r) => r.id === raceId));
  const jpEvent = found && moveLegend(found, (await movedPeriods())[eventKey.legend(found)]);
  const event = koEvent ?? jpEvent;
  if (!event) return undefined;
  // 한국 파일에 아직 없으면 일본서버 날짜 +476일
  const gap = koEvent ? 0 : SERVER_GAP_DAYS * 86_400;
  const idx = cardIndex(cards);
  return event.races.map((r) => {
    const charId = Math.floor(r.card_id / 100);
    const card = idx.train.get(r.card_id) ?? (r.card_id % 100 !== 1 ? idx.train.get(charId * 100 + 2) : undefined) ?? idx.train.get(charId * 100 + 1);
    const startTs = r.start + gap;
    const endTs = r.end + gap;
    return { card, startTs, endTs, start: dayFromTimestamp(startTs), end: dayFromTimestamp(endTs), stats: r.boss_stats ?? jpEvent?.races.find((x) => x.id === r.id)?.boss_stats ?? [] };
  });
}
