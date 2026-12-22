// 한국 공식 카페의 월간 스케줄 공지("우마무스메 프리티 더비 12월 스케줄")에서 뽑기 일정을 읽어,
// gametora 한국 일정과 날짜가 다른 배너만 공지 날짜로 고친다. 공지 형식이 바뀌어 못 읽으면 아무것도 고치지 않는다.
import { dayFromTimestamp, DAY_SEC, KST_OFFSET_SEC } from "./dates.ts";

/** 월간 스케줄 공지 제목: "(수정) 우마무스메 프리티 더비 12월 스케줄" */
export const isSchedulePost = (title: string) => /\d{1,2}월\s*스케줄/.test(title);

export type SchedulePickup = { lane: "train" | "support"; rarity: number; title: string; name: string };

export type ScheduleGacha = {
  /** 시작 타임스탬프(초). 시각이 "점검 완료 후"처럼 정해지지 않으면 그날 12:00 */
  startTs: number;
  /** 시작 시각이 적혀 있지 않음 (점검 완료 후) */
  startLoose: boolean;
  /** 종료 타임스탬프(초). 11:59면 11:59:59 */
  endTs: number;
  pickups: SchedulePickup[];
  /** 공지 제목 줄 ("12월 3일(목) 개최 예정, 픽업 프리티 더비 뽑기 …") */
  heading: string;
};

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&amp;": "&" };

/** 카페 글 HTML에서 본문(#article)만 글자로 꺼낸다. 줄바꿈은 살린다 */
export function articleText(html: string): string {
  const mark = html.indexOf('id="article"');
  if (mark < 0) return "";
  const start = html.indexOf(">", mark) + 1;
  const endMark = html.indexOf('id="commentListBtn"', start);
  const end = endMark < 0 ? html.length : html.lastIndexOf("<", endMark);
  return html
    .slice(start, end)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    // 고친 일정은 예전 날짜를 취소선으로 남기고 새 날짜를 옆에 쓴다 (lib/maintenancePush.ts와 같음)
    .replace(/<(s|strike|del)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(lt|gt|quot|#39|nbsp|amp);/g, (m) => ENTITIES[m])
    .replace(/ /g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

/** 한국 시각(년·월·일·시·분) → 유닉스 타임스탬프(초) */
const krTs = (y: number, m: number, d: number, hh: number, mm: number) => Date.UTC(y, m - 1, d, hh, mm) / 1000 - KST_OFFSET_SEC;

/** 연도가 없는 "12월 3일"은 공지가 올라온 날(refDay)에 가장 가까운 해로 본다 */
function yearNear(m: number, d: number, refDay: number): number {
  const refYear = new Date(refDay * DAY_SEC * 1000).getUTCFullYear();
  let best = refYear;
  for (const y of [refYear - 1, refYear, refYear + 1]) {
    if (Math.abs(Date.UTC(y, m - 1, d) / 1000 / DAY_SEC - refDay) < Math.abs(Date.UTC(best, m - 1, d) / 1000 / DAY_SEC - refDay)) best = y;
  }
  return best;
}

const DATE = String.raw`(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일(?:\s*\([^)]*\))?`;
const PERIOD = new RegExp(String.raw`${DATE}\s*(?:(\d{1,2}):(\d{2})|점검\s*완료\s*후)\s*~\s*${DATE}\s*(\d{1,2}):(\d{2})`);

/** "12월 3일(목) 12:00 ~ 2027년 1월 8일(금) 11:59" 같은 기간 한 줄 */
export function parsePeriod(line: string, refDay: number): Pick<ScheduleGacha, "startTs" | "startLoose" | "endTs"> | null {
  const m = line.match(PERIOD);
  if (!m) return null;
  const [, sy, sm, sd, sh, smin, ey, em, ed, eh, emin] = m;
  const startYear = sy ? Number(sy) : yearNear(Number(sm), Number(sd), refDay);
  const startLoose = sh === undefined;
  const startTs = krTs(startYear, Number(sm), Number(sd), startLoose ? 12 : Number(sh), startLoose ? 0 : Number(smin));
  // 끝 연도가 없으면 시작보다 앞서지 않는 가장 이른 해
  let endYear = ey ? Number(ey) : startYear;
  let endTs = krTs(endYear, Number(em), Number(ed), Number(eh), Number(emin));
  if (!ey && endTs < startTs) endTs = krTs(++endYear, Number(em), Number(ed), Number(eh), Number(emin));
  // 공지의 "11:59"는 그 분이 끝날 때까지다
  return { startTs, startLoose, endTs: endTs + 59 };
}

const RARITY: Record<string, number> = { "★★★": 3, "★★": 2, "★": 1, SSR: 3, SR: 2, R: 1 };
const PICKUP = /^·\s*(★★★|★★|★|SSR|SR|R)\s*\[([^\]]+)\]\s*(.+)$/;

/**
 * 공지 본문에서 뽑기 묶음을 읽는다. "❖ … 뽑기"로 시작해 다음 "❖"까지가 한 묶음이다.
 * 셀렉트 픽업의 "후보" 목록은 유저가 고르는 것이라 배너를 가리키지 않으므로 뺀다.
 */
export function parseSchedule(text: string, refDay: number): ScheduleGacha[] {
  const out: ScheduleGacha[] = [];
  const blocks = text.split(/^❖\s*/m).slice(1);
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim());
    const heading = lines[0] ?? "";
    if (!/뽑기/.test(heading)) continue;
    const periodLine = lines.find((l) => PERIOD.test(l));
    const period = periodLine ? parsePeriod(periodLine, refDay) : null;
    if (!period) continue;
    const pickups: SchedulePickup[] = [];
    let candidates = false;
    for (const line of lines) {
      if (/^-\s/.test(line)) candidates = /후보/.test(line);
      const p = line.match(PICKUP);
      if (!p || candidates) continue;
      const rarity = RARITY[p[1]];
      pickups.push({ lane: p[1].startsWith("★") ? "train" : "support", rarity, title: p[2].trim(), name: p[3].trim() });
    }
    if (pickups.length) out.push({ ...period, pickups, heading });
  }
  return out;
}

/** 공백·가운뎃점·물결표 차이를 무시하고 비교한다 */
export const normName = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・·•‧∙.,!?~〜～'"「」『』()\-]/g, "");

type BannerLike = {
  id: number;
  lane: "train" | "support";
  startTs: number;
  endTs: number;
  paidOnly: boolean;
  /** [카드 ID, 확률, 신규] */
  pickups: [number, number, boolean][];
};

type CardLookup = (lane: "train" | "support", id: number) => { title: string; name: string; rarity: number } | undefined;

export type ScheduleFix = { id: number; startTs: number; endTs: number; prevStartTs: number; prevEndTs: number };

/** 같은 카드의 복각을 잘못 잡지 않도록, 공지 시작일에서 이만큼 안에 있는 배너만 본다 */
const MATCH_WINDOW = 45 * DAY_SEC;

type ScheduleMatch = ScheduleFix & { same: boolean };

/** 공지 뽑기 묶음마다 같은 픽업(★3·SSR 카드 제목+이름)을 가진 배너를 찾는다. 날짜가 이미 같으면 same */
function scheduleMatches(gachas: ScheduleGacha[], banners: BannerLike[], card: CardLookup): ScheduleMatch[] {
  const out: ScheduleMatch[] = [];
  for (const g of gachas) {
    for (const lane of ["train", "support"] as const) {
      const wanted = g.pickups.filter((p) => p.lane === lane && p.rarity === 3).map((p) => normName(p.title) + "|" + normName(p.name));
      if (wanted.length === 0) continue;
      const candidates = banners.filter((b) => {
        if (b.lane !== lane || b.paidOnly || Math.abs(b.startTs - g.startTs) > MATCH_WINDOW) return false;
        const keys = new Set(
          b.pickups.flatMap(([id]) => {
            const c = card(lane, id);
            return c && c.rarity === 3 ? [normName(c.title) + "|" + normName(c.name)] : [];
          }),
        );
        return wanted.every((k) => keys.has(k));
      });
      if (candidates.length === 0) continue;
      const b = candidates.reduce((a, c) => (Math.abs(c.startTs - g.startTs) < Math.abs(a.startTs - g.startTs) ? c : a));
      const sameStart = dayFromTimestamp(b.startTs) === dayFromTimestamp(g.startTs) && (g.startLoose || b.startTs === g.startTs);
      const sameEnd = Math.abs(b.endTs - g.endTs) < 60;
      out.push({
        id: b.id,
        startTs: sameStart ? b.startTs : g.startTs,
        endTs: sameEnd ? b.endTs : g.endTs,
        prevStartTs: b.startTs,
        prevEndTs: b.endTs,
        same: sameStart && sameEnd,
      });
    }
  }
  return out;
}

/**
 * 공지와 시작일이나 종료일이 다른 배너의 고칠 값을 돌려준다.
 * "점검 완료 후" 시작은 시각을 모르므로 날짜만 비교하고, 날짜가 같으면 기존 시작 시각을 둔다.
 */
export function scheduleFixes(gachas: ScheduleGacha[], banners: BannerLike[], card: CardLookup): ScheduleFix[] {
  return latestFixes([{ gachas, url: "" }], banners, card).map(({ id, startTs, endTs, prevStartTs, prevEndTs }) => ({ id, startTs, endTs, prevStartTs, prevEndTs }));
}

/**
 * 여러 공지(최신 순)의 고칠 값. 배너마다 그 배너가 나온 가장 최근 공지만 따른다.
 * 최신 공지가 지금 일정과 같으면 그대로 두고, 예전 공지의 옛 날짜로 되돌리지 않는다
 */
export function latestFixes(notices: { gachas: ScheduleGacha[]; url: string }[], banners: BannerLike[], card: CardLookup): (ScheduleFix & { url: string })[] {
  const settled = new Set<number>();
  const fixes = new Map<number, ScheduleFix & { url: string }>();
  for (const { gachas, url } of notices) {
    const matches = scheduleMatches(gachas, banners, card).filter((m) => !settled.has(m.id));
    for (const { same, ...fix } of matches) {
      settled.add(fix.id);
      if (!same) fixes.set(fix.id, { ...fix, url });
    }
  }
  return [...fixes.values()];
}
