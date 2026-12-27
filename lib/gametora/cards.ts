// gametora 카드·한국서버 출시 예상일·캐릭터(생일).
import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { outfitArt, supportArt, supportFullArt } from "../art";
import { dayFromIso as isoDay } from "../dates";
import { safe } from "../fetchJson";
import { fixKo, stripBrackets } from "../koName";
import { namuCardTitle, namuCharName, realKo, voiceNameKo } from "../namuKo";
import { JP_GACHA_TAG } from "../jpGacha.server";
import { existingImages, load, loadFresh, REVALIDATE } from "./core";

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

const dayFromIso = (iso?: string) => (iso ? isoDay(iso) : null);

/** 카드 목록. 원본 두 파일(약 830KB) 대신 줄인 목록(약 260KB)만 캐시하고, 한 요청 안에서는 한 번만 읽는다 */
export const getCards = cache(async (): Promise<Card[]> => withFoundArt(await safe("gametora 카드", cardsCore, [])));

/**
 * 한국서버 미출시 카드도 gametora에 큰 일러스트가 먼저 올라오는 경우가 많아서, 있으면 그걸 쓴다.
 * 아직 없는 최신 카드는 gametora 전체 일러스트(300×400), 그마저 없으면 작은 그림.
 * 이미지 확인이 잠깐 실패해도 6시간 캐시에 남지 않게 캐시한 목록을 꺼낸 뒤에 고른다
 */
async function withFoundArt(cards: Card[]): Promise<Card[]> {
  const unreleased = cards.filter((c) => c.lane === "support" && c.releaseKr === null);
  if (unreleased.length === 0) return cards;
  const found = await existingImages(unreleased.flatMap((c) => [supportArt(c.id, true), supportFullArt(c.id)]));
  return cards.map((c) => {
    if (c.lane !== "support" || c.releaseKr !== null) return c;
    const art = [supportArt(c.id, true), supportFullArt(c.id)].find((u) => found.has(u));
    return art ? { ...c, art } : c;
  });
}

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
      return [...train, ...support];
    },
  ["cards-v5"],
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
