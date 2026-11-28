// 일본서버 픽업 가챠 일정을 여러 출처에서 모아 하나로 합친다.
// - gametora: 픽업 카드·제공 비율. 일반 픽업만 있고 셀렉트 픽업은 없다.
// - umapyoi.net: 일본 공식 데이터에서 뽑은 가챠 목록. 날짜·배너 이미지가 정확하고 셀렉트 픽업까지 있다.
// 같은 배너는 두 곳의 ID가 같다. 날짜는 umapyoi를, 픽업은 gametora를 먼저 쓴다.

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

export type JpSource = "gametora" | "umapyoi";

export type JpBanner = JpRawBanner & {
  lane: JpLane;
  /** 유저가 픽업 카드를 직접 고르는 셀렉트 픽업 (정해진 픽업이 없다) */
  select: boolean;
  /** 일본 공식 배너 이미지 (umapyoi) */
  officialArt: string | null;
  sources: JpSource[];
  /** 출처끼리 시작 시각이 3시간 넘게 달라 umapyoi 쪽을 쓴 배너 */
  dateConflict: boolean;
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

/**
 * 출처를 합친다. 한 출처가 비어 있어도(불러오기 실패) 나머지로 채운다.
 * umapyoiCards: gametora에 아직 없는 일반 픽업의 픽업 카드 ID (umapyoi 상세에서 읽음)
 */
export function mergeJpBanners(input: {
  gametora: { train: JpRawBanner[]; support: JpRawBanner[] };
  umapyoi: UmapyoiGacha[];
  umapyoiCards?: Record<number, number[]>;
}): JpBanner[] {
  const out = new Map<number, JpBanner>();
  for (const lane of ["train", "support"] as const) {
    for (const b of input.gametora[lane]) {
      if (b.start >= FAR_FUTURE) continue;
      out.set(b.id, { ...b, lane, select: false, officialArt: null, sources: ["gametora"], dateConflict: false });
    }
  }
  for (const u of umapyoiPickups(input.umapyoi)) {
    const lane: JpLane = u.card_type === "Outfit" ? "train" : "support";
    const known = out.get(u.id);
    if (known) {
      const dateConflict = Math.abs(known.start - u.start_date) > 3 * 3600;
      out.set(u.id, { ...known, start: u.start_date, end: u.end_date, officialArt: u.image_url, sources: ["gametora", "umapyoi"], dateConflict });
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
    });
  }
  return [...out.values()].sort((a, b) => a.start - b.start || a.id - b.id);
}

/** 상세를 더 읽어야 하는 배너: gametora에 아직 없는 일반 픽업 */
export function missingRegularPickups(gametoraIds: Set<number>, list: UmapyoiGacha[]): number[] {
  return umapyoiPickups(list).filter((u) => u.type === REGULAR && !gametoraIds.has(u.id)).map((u) => u.id);
}
