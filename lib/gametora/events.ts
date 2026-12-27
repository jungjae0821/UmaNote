// gametora 이벤트(스토리·챔미·리오히·레전드·인자연구·기능시험·마스터즈)와 레전드 레이스 상대 상세.
import "server-only";
import { movedEvents, type EventPeriod, type NoticeEvent } from "../scheduleNotices";
import { scheduleNews } from "../scheduleNotices.server";
import { unstable_cache } from "next/cache";
import { EDITION_BANNER, storyEventArt } from "../art";
import { DAILY_REFRESH_SECONDS, DAILY_REFRESH_TAG } from "../cacheTags";
import { dayFromTimestamp, DAY_SEC, SERVER_GAP_DAYS } from "../dates";
import { safe } from "../fetchJson";
import { fixKo } from "../koName";
import { storyNameKo } from "../storyNameKo";
import { plannerEditions, type PlannerEdition, type PlannerEditionKind } from "../plannerEventSchedule";
import { fetchPlannerModules } from "../plannerSource";
import { JP_GACHA_TAG } from "../jpGacha.server";
import sheetRewards from "../data/sheetRewards.json";
import eventBanners from "../data/eventBanners.json";
import { FAR_FUTURE, load, loadFresh } from "./core";
import { cardIndex, getCards, type Card } from "./cards";

const PLANNER_REVALIDATE = DAILY_REFRESH_SECONDS;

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
const plannerEditionsCore = unstable_cache(
  async (): Promise<PlannerEdition[]> => {
    const { app, source } = await fetchPlannerModules();
    return plannerEditions(app, source);
  },
  ["planner-editions-v2"],
  { revalidate: PLANNER_REVALIDATE, tags: [DAILY_REFRESH_TAG] },
);
const getPlannerEditions = () => safe("uma.guide 인자연구·기능시험·마스터즈 일정", plannerEditionsCore, [] as PlannerEdition[]);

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
/** 챔미·리오히 경기 조건 (잔디 2400m, 도쿄 + 세부 조건) */
const raceInfo = (r: RawRace) => ({ ground: ground(r.ground), distance: r.distance, track: TRACK_NAME[r.track], ...conditions(r) });

/**
 * 한국 목록 뒤에, 한국 파일에 아직 없는 일본서버 이벤트를 shift로 옮겨 붙인다. ID는 두 서버가 같다.
 * ids: 같은 이벤트인지 볼 ID들 (레전드 레이스는 상대별 레이스 ID)
 */
function withJp<T>(ko: T[], jp: T[], ids: (e: T) => number[], shift: (e: T) => T & { estimated: true }): (T & { estimated?: boolean })[] {
  const known = new Set(ko.flatMap(ids));
  return [...(ko as (T & { estimated?: boolean })[]), ...jp.filter((e) => !ids(e).some((id) => known.has(id))).map(shift)];
}

/** 일정이 바뀐 일본서버 이벤트를 찾을 때 쓰는 이름표 */
const eventKey = {
  cm: (e: RawCm) => `cm-${e.id}`,
  loh: (e: RawLoh) => `loh-${e.id}`,
  legend: (e: { races: { id: number }[] }) => `legend-${e.races[0]?.id}`,
  story: (e: RawStory) => `story-${e.id}`,
};
const NOTICE_EDITION: Record<PlannerEditionKind, string> = { masters: "マスターズチャレンジ", research: "アグネスタキオンの因子研究", exam: "トレーナー技能試験" };
/** 끝난 지 이만큼 지난 이벤트는 바뀐 일정을 찾지 않는다 */
const MOVED_KEEP_SEC = 60 * DAY_SEC;

/** 일본 공식 공지에서 일정이 바뀐 이벤트 (이벤트 이름표 → 일본서버의 새 기간) */
const getMovedEvents = unstable_cache(
  async (): Promise<Record<string, EventPeriod>> => {
    const [cm, loh, legend, story, chars, editions, news] = await Promise.all([
      loadFresh<RawCm[]>("events/champions-meeting"),
      loadFresh<RawLoh[]>("events/league-of-heroes"),
      loadFresh<RawLegend[]>("events/legend-race"),
      loadFresh<RawStory[]>("events/story-events"),
      loadFresh<{ char_id: number; name_ja?: string }[]>("characters"),
      // 실패를 삼킨 빈 목록이 이 캐시에 남지 않게 감싸지 않은 쪽을 부른다
      plannerEditionsCore(),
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
  const GAP = SERVER_GAP_DAYS * DAY_SEC;
  const shift = <T extends { start: number; end: number }>(e: T): T & { estimated: true } => ({ ...e, start: e.start + GAP, end: e.end + GAP, estimated: true });
  const shiftLegend = (e: RawLegend) => ({ ...shift(e), races: e.races.map((r) => ({ ...r, start: r.start + GAP, end: r.end + GAP })) });
  const cm = withJp(cmKo, cmJp, (e) => [e.id], shift);
  const loh = withJp(lohKo, lohJp, (e) => [e.id], shift);
  const legend = withJp(legendKo, legendJp, (e) => e.races.map((r) => r.id), shiftLegend);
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
        race: raceInfo(e.race),
      }),
    ),
    ...loh.map(
      (e): GameEvent => ({
        kind: "loh",
        id: `loh-${e.id}`,
        name: `리그 오브 히어로즈 #${e.id}`,
        ...base(e.start, e.end, e.estimated),
        race: raceInfo(e.race),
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
  const gap = koEvent ? 0 : SERVER_GAP_DAYS * DAY_SEC;
  const idx = cardIndex(cards);
  return event.races.map((r) => {
    const charId = Math.floor(r.card_id / 100);
    const card = idx.train.get(r.card_id) ?? (r.card_id % 100 !== 1 ? idx.train.get(charId * 100 + 2) : undefined) ?? idx.train.get(charId * 100 + 1);
    const startTs = r.start + gap;
    const endTs = r.end + gap;
    return { card, startTs, endTs, start: dayFromTimestamp(startTs), end: dayFromTimestamp(endTs), stats: r.boss_stats ?? jpEvent?.races.find((x) => x.id === r.id)?.boss_stats ?? [] };
  });
}
