// GameWith 챔피언스 미팅 공략 글에서 추천 우마무스메와 경기 조건을 읽는다 (scripts/sync-cm-picks.mjs).
import { kstDate } from "./dates.ts";

export type CmCourse = { track: string; distance: number; dirt: boolean; season: number };
export type CmRace = { id: number; start: number; end: number; race: { track: number; distance: number; ground: number; season: number } };
/** 글에 적힌 추천 하나. article은 그 우마무스메의 평가 글 번호 */
export type CmPick = { name: string; article: number; style: string };
export type CmArticle = { course: CmCourse; month: number; picks: CmPick[]; /** 작전이나 평가 글 링크를 읽지 못한 추천 */ unread: string[] };
export type PickCard = { card_id: number; name_jp: string; five_star_stats: number[]; stat_bonus: number[] };

// gametora 경기장 번호. 여기 없는 경기장(해외 등)은 거리·바닥·계절만 대조한다
const TRACKS: Record<number, string> = {
  10001: "札幌", 10002: "函館", 10003: "新潟", 10004: "福島", 10005: "中山",
  10006: "東京", 10007: "中京", 10008: "京都", 10009: "阪神", 10010: "小倉", 10101: "大井",
};
const DOMESTIC = new Set(Object.values(TRACKS));
const SEASONS = ["春", "夏", "秋", "冬"];
const STYLES: Record<string, string> = { 大逃げ: "대도주", 逃げ: "도주", 先行: "선행", 差し: "선입", 追込: "추입", 追い込み: "추입" };

/** 편집 중이라 주석으로 가려 둔 추천이 섞이지 않게 주석부터 지운다 */
const clean = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/g, "");
/** 태그를 | 하나로 바꾼 글 */
const text = (html: string) =>
  html.replace(/<[^>]*>/g, "|").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/(\s*\|\s*)+/g, "|").trim();

/** 챔미 모음 글이 링크하는 공략 글 번호 */
export function cmArticleIds(indexHtml: string): number[] {
  const ids = [...clean(indexHtml).matchAll(/<a\s[^>]*\/uma-musume\/article\/show\/(\d+)[^>]*>([\s\S]*?)<\/a>/g)]
    .filter((m) => /チャンミ.*おすすめキャラ|チャンピオンズミーティング|攻略\/おすすめキャラと育成/.test(text(m[2])))
    .map((m) => Number(m[1]));
  return [...new Set(ids)];
}

/** 챔미 공략 글. 형식이 다르거나 추천이 아직 없으면 null */
export function parseCmArticle(html: string): CmArticle | null {
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1].match(/チャンミ.*おすすめキャラ.*?(\d{4})年(\d{1,2})月/);
  const body = clean(html);
  const cond = text(body).match(/\|場所\|距離\|バ場\|([^|]+)\|(\d{4})m\|(?:[(（][^|]*[)）]\|)?(芝|ダート)[^|]*\|コース\|(?:[^|]+\|){2,6}?([春夏秋冬])\|/);
  const section = body.match(/<h2[^>]*>[^<]*チャンミ[^<]*のおすすめウマ娘<\/h2>([\s\S]*?)(?=<h2\b|$)/)?.[1];
  if (!title || !cond || !section) return null;
  const picks: CmPick[] = [];
  const unread: string[] = [];
  // 「새로 추가된 추천」 아래에 여러 명이 h4로 묶이기도 한다. 작전 칸이 없는 h4는 앞 추천의 설명이라 이어 붙인다
  const blocks: string[] = [];
  for (const part of section.split(/(?=<h[34]\b)/)) {
    if (part.startsWith("<h4") && blocks.length && !part.includes("おすすめ戦法")) blocks[blocks.length - 1] += part;
    else blocks.push(part);
  }
  for (const block of blocks) {
    const name = text(block.match(/^<h([34])[^>]*>([\s\S]*?)<\/h\1>/)?.[2] ?? "");
    const styles = text(block).match(/おすすめ戦法\|([^|]+)/)?.[1].split(/[\/／・、]/).map((s) => STYLES[s.trim()]);
    const article = block.match(/<a\s[^>]*\/uma-musume\/article\/show\/(\d+)[^>]*>[^<]*(?:性能|評価)/)?.[1];
    // 작전 칸이 없는 제목은 추천이 아니라 일람표나 설명이다
    if (!name || !styles) continue;
    if (article && styles.every(Boolean)) picks.push({ name, article: Number(article), style: styles.join("·") });
    else unread.push(name);
  }
  if (!picks.length) return null;
  return {
    course: { track: cond[1], distance: Number(cond[2]), dirt: cond[3] === "ダート", season: SEASONS.indexOf(cond[4]) + 1 },
    month: Number(title[1]) * 12 + Number(title[2]) - 1,
    picks,
    unread,
  };
}

const monthOf = (ts: number) => {
  const d = kstDate(ts);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/** 글의 코스·시기와 맞는 회차. 점검으로 개최가 밀리면 글 제목의 달보다 늦어질 수 있다 */
export function isArticleFor(cm: CmRace, a: CmArticle): boolean {
  const { race } = cm;
  const track = TRACKS[race.track];
  const late = monthOf(cm.start) - a.month;
  return (
    race.distance === a.course.distance &&
    (race.ground === 2) === a.course.dirt &&
    // 5는 벚꽃이 피는 봄
    (race.season === 5 ? 1 : race.season) === a.course.season &&
    (track ? track === a.course.track : !DOMESTIC.has(a.course.track)) &&
    late >= -1 &&
    late <= 3
  );
}

/** 우마무스메 평가 글을 카드 ID로 바꾼다. 의상 이름이 글에 없어서 이름과 성장률로 찾고, 겹치면 ★5 기초 능력까지 본다. 하나로 정해지지 않으면 null */
export function cardOfArticle(html: string, cards: PickCard[]): number | null {
  const name = html.match(/<title>【ウマ娘】([^<(（]+)/)?.[1].replace(/の評価.*$/, "").trim();
  const t = text(clean(html));
  const bonus = t.match(/の成長率\|\+?(\d+)%\|\+?(\d+)%\|\+?(\d+)%\|\+?(\d+)%\|\+?(\d+)%/)?.slice(1).join();
  if (!name || !bonus) return null;
  const hits = cards.filter((c) => c.name_jp === name && c.stat_bonus.join() === bonus);
  if (hits.length === 1) return hits[0].card_id;
  const stats = t.match(/\|星5\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|/)?.slice(1).join();
  const exact = hits.filter((c) => c.five_star_stats.join() === stats);
  return exact.length === 1 ? exact[0].card_id : null;
}
