import { SERVER_GAP_DAYS } from "./dates.ts";
import type { Income } from "./jewelPlan.ts";
import type { OperatorNews } from "./operatorNews.ts";

// 봄·가을 GⅠ 캠페인(GⅠ 기념 미션)은 실제 경마 GⅠ 날짜에 맞춰 열린다.
// 한국서버도 같은 계절에 일본의 1년 전 미션을 그대로 열기 때문에(보상 시트: 일본 2025 가을 → 한국 2026 가을),
// 다른 이벤트처럼 +476일이 아니라 일본 날짜의 1년 뒤 같은 월·일로 옮긴다.

const G1 = /G[Ⅰ1１]/;
const DAY_MS = 86_400_000;

/** 일본 날짜(일 번호) → 1년 뒤 같은 월·일의 한국 예상일 */
export function g1KrDay(jpDay: number): number {
  const d = new Date(jpDay * DAY_MS);
  return Math.floor(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()) / DAY_MS);
}

/** 운영 선물·로그인을 뺀 GⅠ 기념 미션 */
export function isG1Mission(i: Pick<Income, "source" | "category" | "name">): boolean {
  if (i.source === "gift" || i.source === "login") return false;
  const category = i.category ?? i.source;
  return category === "g1" || ((category === "limited" || category === "missions/limited") && G1.test(i.name));
}

const NOTICE_PREFIX = "g1-notice-";
const plain = (html: string) => html.replace(/<br\s*\/?>|<\/(?:h[1-6]|p|div|li)>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

/**
 * 일본 공식 「秋/春のGⅠキャンペーン」 공지에서 경기별 기간 한정 미션 일정을 읽는다.
 * gametora·uma.guide에 미션이 올라오기 전에도 일정을 잡기 위한 것으로, 공지에는 쥬얼 수가 없어서
 * 보상량은 비워 두고 보상 시트의 최신 GⅠ 미션 보상을 쓴다 (applyFutureSheetRewards).
 */
export function g1NoticeIncomes(news: OperatorNews[]): Income[] {
  const rows = new Map<string, Income>();
  for (const n of news) {
    if (!G1.test(n.title) || !/キャンペーン|ミッション/.test(n.title) || !n.message) continue;
    const posted = new Date((n.post_at + 9 * 3600) * 1000);
    const year = (month: number) => {
      const diff = month - (posted.getUTCMonth() + 1);
      return posted.getUTCFullYear() + (diff < -6 ? 1 : diff > 6 ? -1 : 0);
    };
    const day = (m: string, d: string) => Math.floor(Date.UTC(year(Number(m)), Number(m) - 1, Number(d)) / DAY_MS);
    const campaign = n.title.match(/((?:春|秋)?のGⅠキャンペーン\s*第\s*\d+\s*弾|GⅠキャンペーン|(?:春|秋)?のGⅠ記念ミッション\s*第\s*\d+\s*弾)/)?.[1]?.replace(/\s+/g, "") ?? "GⅠキャンペーン";
    const text = plain(n.message);
    for (const m of text.matchAll(/【([^【】]+?)応援の期間限定ミッション】\s*(\d{1,2})\/(\d{1,2})\s*\d{1,2}:\d{2}\s*[～~〜]\s*(\d{1,2})\/(\d{1,2})/g)) {
      const startJp = day(m[2], m[3]);
      let endJp = day(m[4], m[5]);
      if (endJp < startJp) endJp = Math.floor(Date.UTC(year(Number(m[4])) + 1, Number(m[4]) - 1, Number(m[5])) / DAY_MS);
      const id = `${NOTICE_PREFIX}${startJp}`;
      rows.set(id, {
        id, source: "limited", category: "limited", name: `${campaign} ${m[1].trim()}`,
        startJp, endJp, startKr: startJp + SERVER_GAP_DAYS, endKr: endJp + SERVER_GAP_DAYS,
        free: 0, trainTickets: 0, supportTickets: 0,
        reference: `https://umamusume.jp/news/detail?id=${n.announce_id}`,
        condition: "공지의 경기별 기간 한정 미션 전부 클리어",
      });
    }
  }
  return [...rows.values()];
}

/**
 * GⅠ 기념 미션의 한국 날짜를 일본 날짜의 1년 뒤로 옮기고,
 * 같은 날 시작하는 미션이 실제 미션 자료(gametora·uma.guide)에 있으면 공지에서 읽은 일정은 뺀다.
 * 시트 행(sheet-)은 이미 한국 날짜가 적혀 있어 그대로 두고, fromJp보다 앞선 지난 개최도 건드리지 않는다.
 */
export function applyG1Schedule(incomes: Income[], fromJp = -Infinity): Income[] {
  const jpDay = (i: Income) => i.startJp ?? i.startKr - SERVER_GAP_DAYS;
  const real = new Set(incomes.filter(i => isG1Mission(i) && !i.id.startsWith(NOTICE_PREFIX) && !i.id.startsWith("sheet-")).map(jpDay));
  return incomes.flatMap(i => {
    if (i.id.startsWith("sheet-") || !isG1Mission(i)) return [i];
    const startJp = jpDay(i), endJp = i.endJp ?? i.endKr - SERVER_GAP_DAYS;
    if (startJp < fromJp) return [i];
    if (i.id.startsWith(NOTICE_PREFIX) && real.has(startJp)) return [];
    return [{ ...i, startJp, endJp, startKr: g1KrDay(startJp), endKr: g1KrDay(endJp) }];
  });
}
