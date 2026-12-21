// 일본서버 픽업 가챠 일정을 여러 출처에서 모아 하나로 합친다.
// - gametora: 픽업 카드·제공 비율. 일반 픽업만 있고 셀렉트 픽업은 없다.
// - umapyoi.net: 일본 공식 데이터에서 뽑은 가챠 목록. 날짜·배너 이미지가 정확하고 셀렉트 픽업까지 있다.
// - 공식 가챠 공지(umapyoi 공지 미러): 개최 당일 올라온다. 배너 이미지 파일명의 가챠 ID, 개최 기간, 픽업 이름을 읽는다.
//   다른 두 출처가 아직 올리지 않은 새 배너를 먼저 채우는 용도다.
// 같은 배너는 세 곳의 ID가 같다. 날짜는 umapyoi → 공식 공지 순, 픽업은 gametora를 먼저 쓴다.

import { pickEnd } from "./gachaEnd.ts";
import { KST_OFFSET_SEC, kstDate } from "./dates.ts";

export type JpLane = "train" | "support";

/** gametora 가챠 파일의 배너 하나 (lib/gametora.ts RawBanner와 같은 모양) */
export type JpRawBanner = {
  id: number;
  start: number;
  end: number;
  lineup: Record<string, number[]>;
  pickups?: [number, number, boolean][];
  rarityOdds?: [number, number, number];
  restriction?: string;
};

/** umapyoi.net /api/v1/gacha 목록의 항목 */
export type UmapyoiGacha = { id: number; card_type: string; type: number; start_date: number; end_date: number; image_url: string | null };

export type JpSource = "gametora" | "umapyoi" | "official";

export type JpBanner = JpRawBanner & {
  lane: JpLane;
  /** 유저가 픽업 카드를 직접 고르는 셀렉트 픽업 (정해진 픽업이 없다) */
  select: boolean;
  /** 일본 공식 배너 이미지 (umapyoi) */
  officialArt: string | null;
  sources: JpSource[];
  /** 출처끼리 시작 시각이 3시간 넘게 달라 umapyoi 쪽을 쓴 배너 */
  dateConflict: boolean;
  /** 공식 공지에만 있고 gametora 카드 목록에서 아직 찾지 못한 픽업 (새 카드) */
  unmatchedPickups: OfficialPickup[];
  /** 공식 공지의 픽업 전체 (카드 ID를 찾았으면 id). 임시 주소를 정식 카드 주소로 바꿀 때 쓴다 */
  officialPickups: OfficialPickup[];
};

/** umapyoi /api/v1/news 항목 (공식 공지 원문) */
export type OfficialNotice = { announce_id: number; title: string; message?: string; post_at: number };

/** 공식 공지의 픽업 한 줄: ★★★ [의상]이름, SSR [카드 제목]이름 */
export type OfficialPickup = {
  rarity: number;
  title: string;
  name: string;
  isNew: boolean;
  /** 같은 캐릭터의 기존 카드에서 찾은 한국어 이름 */
  nameKo?: string;
  /** 공지 안에서 몇 번째 픽업인지 (임시 주소 /characters/p<배너>-<순번>에 쓴다) */
  slot?: number;
  /** 카드 ID. gametora 카드 목록이나 umapyoi 상세에서 찾았을 때만 */
  id?: number;
  /** 캐릭터 ID. 같은 캐릭터의 기존 카드가 있을 때만 */
  charId?: number;
};

/** 공식 공지에서 읽은 픽업 가챠 하나 */
export type OfficialGacha = {
  id: number;
  lane: JpLane;
  start: number;
  end: number;
  select: boolean;
  art: string;
  pickups: OfficialPickup[];
  noticeId: number;
};

// umapyoi type: 3 일반 픽업, 11 육성 셀렉트 픽업, 12 서포트 셀렉트 픽업. 그 밖은 상설·유료·확정 가챠
const REGULAR = 3;
const SELECT = new Set([11, 12]);
const PICKUP_ID = (id: number) => id >= 30_000 && id < 40_000;
const FAR_FUTURE = Date.UTC(2035, 0, 1) / 1000;

/** umapyoi 목록에서 일정에 넣을 픽업 가챠 */
export function umapyoiPickups(list: UmapyoiGacha[]): UmapyoiGacha[] {
  return list.filter((g) => PICKUP_ID(g.id) && (g.type === REGULAR || SELECT.has(g.type)) && g.start_date < FAR_FUTURE && g.end_date > g.start_date);
}

const html2text = (html: string) =>
  html
    .replace(/<img[^>]*src="([^"]+)"[^>]*>/gi, "\n[[IMG $1]]\n")
    .replace(/<br\s*\/?>|<\/(?:h\d|p|div|li|tr|figure)>|<h\d[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
const PERIOD = /開催期間\s*(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})\s*[～~〜]\s*(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/g;
const PICKUP_LINE = /^[・\s]*(★{1,3}|SSR|SR|R)\s*\[([^\]\n]+)\]\s*([^\n]+?)\s*$/gm;
const SUPPORT_RARITY: Record<string, number> = { R: 1, SR: 2, SSR: 3 };
// 유료 전용·확정 가챠는 픽업 일정이 아니다 (ID가 3만 번대여도 뺀다)
const PAID = /確定|トゥインクルコレクション|有償ジュエル1500個|10回引く!（有償）/;

/**
 * 공식 가챠 공지에서 픽업 가챠를 읽는다. 배너 이미지(gacha_banner_<ID>.png)마다 하나씩,
 * 그 이미지 앞의 가장 가까운 「開催期間」을 기간으로, 이미지 뒤의 ★/SSR 줄을 픽업으로 본다.
 * 공지에는 연도가 없어서 게시일 연도를 쓰고, 해를 넘기는 기간은 다음 해로 본다.
 */
export function parseGachaNotices(news: OfficialNotice[]): OfficialGacha[] {
  const out = new Map<number, OfficialGacha>();
  for (const n of [...news].sort((a, b) => a.post_at - b.post_at)) {
    if (!/ガチャ/.test(n.title) || !/ピックアップ/.test(n.title) || PAID.test(n.title)) continue;
    const text = html2text(n.message ?? "");
    if (PAID.test(text)) continue;
    const posted = kstDate(n.post_at);
    const periods = [...text.matchAll(PERIOD)].map((m) => {
      const [sm, sd, sh, smin, em, ed, eh, emin] = m.slice(1).map(Number);
      let year = posted.getUTCFullYear();
      if (sm < posted.getUTCMonth() + 1 - 6) year += 1;
      const start = Date.UTC(year, sm - 1, sd, sh, smin) / 1000 - KST_OFFSET_SEC;
      let end = Date.UTC(year, em - 1, ed, eh, emin, emin === 59 ? 59 : 0) / 1000 - KST_OFFSET_SEC;
      if (end < start) end = Date.UTC(year + 1, em - 1, ed, eh, emin, emin === 59 ? 59 : 0) / 1000 - KST_OFFSET_SEC;
      return { at: m.index, start, end };
    });
    const banners = [...text.matchAll(/\[\[IMG ([^\]]*gacha_banner_(\d+)\.png[^\]]*)\]\]/g)];
    banners.forEach((m, i) => {
      const id = Number(m[2]);
      if (!PICKUP_ID(id)) return;
      const at = m.index;
      const period = periods.filter((p) => p.at < at).at(-1) ?? periods.find((p) => p.at > at);
      if (!period) return;
      const segment = text.slice(at, banners[i + 1]?.index ?? text.length).split("注意事項")[0];
      const pickups = new Map<string, OfficialPickup>();
      let isNew = false;
      for (const line of segment.split("\n")) {
        if (line.startsWith("■")) isNew = /新登場/.test(line);
        for (const p of line.matchAll(PICKUP_LINE)) {
          const rarity = p[1].startsWith("★") ? p[1].length : SUPPORT_RARITY[p[1]];
          const key = `${p[2]}|${p[3]}`;
          const prev = pickups.get(key);
          pickups.set(key, { rarity, title: p[2].trim(), name: p[3].trim(), isNew: isNew || !!prev?.isNew });
        }
      }
      const list = [...pickups.values()];
      const heading = text.slice(Math.max(0, at - 40), at);
      out.set(id, { id, lane: laneOf(segment, heading), start: period.start, end: period.end, select: /セレクト/.test(n.title), art: m[1], pickups: list, noticeId: n.announce_id });
    });
  }
  return [...out.values()];
}

function laneOf(segment: string, heading: string): JpLane {
  if (/^[・\s]*★/m.test(segment)) return "train";
  if (/^[・\s]*(?:SSR|SR|R)\s*\[/m.test(segment)) return "support";
  return /サポートカード[^育]*$/.test(heading) ? "support" : "train";
}

/** 카드 ID를 아직 모르는 새 카드의 임시 상세 주소 조각 (p<배너 ID>-<공지 안 순번>) */
export const pendingSlug = (bannerId: number, slot: number) => `p${bannerId}-${slot}`;
export function parsePendingSlug(slug: string): { bannerId: number; slot: number } | null {
  const m = /^p(\d+)-(\d+)$/.exec(slug);
  return m ? { bannerId: Number(m[1]), slot: Number(m[2]) } : null;
}

/** 이름 맞추기 열쇠: 괄호·공백을 빼고 전각/반각을 맞춘다 */
export const pickupKey = (title: string, name: string) => `${title}|${name}`.normalize("NFKC").replace(/[\[\]\s]/g, "");

/**
 * 출처를 합친다. 한 출처가 비어 있어도(불러오기 실패) 나머지로 채운다.
 * umapyoiCards: gametora에 아직 없는 일반 픽업의 픽업 카드 ID (umapyoi 상세에서 읽음)
 */
export function mergeJpBanners(input: {
  gametora: { train: JpRawBanner[]; support: JpRawBanner[] };
  umapyoi: UmapyoiGacha[];
  umapyoiCards?: Record<number, number[]>;
  /** 공식 가챠 공지에서 읽은 배너 */
  official?: OfficialGacha[];
  /** 공식 공지 픽업 이름 → gametora 카드 ID. 열쇠는 `${lane}:${pickupKey(제목, 이름)}` */
  cardIds?: Map<string, number>;
  /** 일본어 캐릭터 이름 → 한국어 이름 (gametora 기존 카드) */
  charNames?: Map<string, string>;
  /** 일본어 캐릭터 이름 → 캐릭터 ID (gametora 기존 카드) */
  charIds?: Map<string, number>;
  /** umapyoi 상세의 픽업 카드 ID와 이름. 공지 픽업 이름과 맞춰 카드 ID를 먼저 알아낸다 */
  umapyoiDetails?: Record<number, { id: number; title: string; nameJp: string }[]>;
}): JpBanner[] {
  const out = new Map<number, JpBanner>();
  for (const lane of ["train", "support"] as const) {
    for (const b of input.gametora[lane]) {
      if (b.start >= FAR_FUTURE) continue;
      out.set(b.id, { ...b, lane, select: false, officialArt: null, sources: ["gametora"], dateConflict: false, unmatchedPickups: [], officialPickups: [] });
    }
  }
  for (const u of umapyoiPickups(input.umapyoi)) {
    const lane: JpLane = u.card_type === "Outfit" ? "train" : "support";
    const known = out.get(u.id);
    if (known) {
      const dateConflict = Math.abs(known.start - u.start_date) > 3 * 3600;
      out.set(u.id, { ...known, start: u.start_date, end: pickEnd(u.id, u.end_date, known.end), officialArt: u.image_url, sources: ["gametora", "umapyoi"], dateConflict });
      continue;
    }
    const cards = input.umapyoiCards?.[u.id] ?? [];
    out.set(u.id, {
      id: u.id,
      start: u.start_date,
      end: u.end_date,
      lineup: {},
      // 제공 비율과 신규 여부는 gametora에 올라오기 전까지 모른다 (비율 0 = 모름)
      pickups: SELECT.has(u.type) ? [] : cards.map((id) => [id, 0, false] as [number, number, boolean]),
      lane,
      select: SELECT.has(u.type),
      officialArt: u.image_url,
      sources: ["umapyoi"],
      dateConflict: false,
      unmatchedPickups: [],
      officialPickups: [],
    });
  }
  for (const o of input.official ?? []) {
    const matched: [number, number, boolean][] = [];
    const unmatched: OfficialPickup[] = [];
    const resolved = o.pickups.map((p, slot): OfficialPickup => {
      const key = pickupKey(p.title, p.name);
      const gametoraId = input.cardIds?.get(`${o.lane}:${key}`);
      const umapyoiId = input.umapyoiDetails?.[o.id]?.find((d) => pickupKey(d.title, d.nameJp) === key)?.id;
      const r = { ...p, slot, id: gametoraId ?? umapyoiId, charId: input.charIds?.get(p.name), nameKo: input.charNames?.get(p.name) };
      if (gametoraId === undefined) unmatched.push(r);
      else matched.push([gametoraId, 0, p.isNew]);
      return r;
    });
    const known = out.get(o.id);
    if (known) {
      // 날짜는 umapyoi·gametora를 그대로 두고, 픽업이 비어 있으면(아직 상세가 없는 새 배너) 공지로 채운다
      const fill = !known.select && (known.pickups ?? []).length === 0;
      // umapyoi 상세의 카드 ID가 먼저 와도 gametora 카드 목록에 그 카드가 없으면 화면에서 빠진다.
      // 그때까지는 공지의 이름을 남겨 둔다 (gametora 카드 목록을 읽었을 때만 판단한다)
      const keepNames = !fill && !known.select && !known.sources.includes("gametora") && (input.cardIds?.size ?? 0) > 0;
      out.set(o.id, {
        ...known,
        end: pickEnd(o.id, known.end, o.end),
        officialArt: known.officialArt ?? o.art,
        sources: [...known.sources, "official"],
        officialPickups: resolved,
        ...(fill ? { pickups: matched, unmatchedPickups: unmatched } : keepNames ? { unmatchedPickups: unmatched } : {}),
      });
      continue;
    }
    out.set(o.id, {
      id: o.id,
      start: o.start,
      end: o.end,
      lineup: {},
      pickups: o.select ? [] : matched,
      lane: o.lane,
      select: o.select,
      officialArt: o.art,
      sources: ["official"],
      dateConflict: false,
      unmatchedPickups: o.select ? [] : unmatched,
      officialPickups: resolved,
    });
  }
  return [...out.values()].sort((a, b) => a.start - b.start || a.id - b.id);
}

/** 상세를 더 읽어야 하는 배너: gametora에 아직 없는 일반 픽업 */
export function missingRegularPickups(gametoraIds: Set<number>, list: UmapyoiGacha[]): number[] {
  return umapyoiPickups(list).filter((u) => u.type === REGULAR && !gametoraIds.has(u.id)).map((u) => u.id);
}
