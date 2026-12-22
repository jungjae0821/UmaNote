// 일본 공식 공지에서 바뀐 일정(연장·재개·일정 조정)을 읽는다. 일본은 일정 변경을 두 가지로 알린다.
// 1) 개최 공지의 「開催期間」을 새 날짜로 고친다
// 2) 따로 올린 공지에 "「가챠 이름」 … 1/11 11:59まで延長"처럼 적는다
// 이름과 날짜가 분명하게 짝지어진 것만 쓰고, 애매하면 원래 일정을 그대로 둔다.
import type { OfficialNotice } from "./jpGacha.ts";
import { DAY_SEC, KST_OFFSET_SEC, kstDate } from "./dates.ts";

export type NoticeGacha = { id: number; lane: "train" | "support"; start: number; end: number; /** 개최 공지 번호 (배너 이미지 주소에 있다) */ announce: number | null; /** 연장이 예고돼 새 종료일을 기다리는 가챠 */ pending?: boolean };
export type NoticePeriod = { start: number | null; end: number };

const HOUR = 3600;
/** 원래 일정에서 이보다 멀리 옮겨진 날짜는 다른 회차이거나 잘못 읽은 것으로 본다 */
const MAX_MOVE = 120 * DAY_SEC;

const toLines = (html: string) =>
  html
    .replace(/<br\s*\/?>|<\/?(?:h\d|p|div|li|tr|td|th|figure|ul|ol|table)(?:\s[^>]*)?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .normalize("NFKC")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

/** 이름 맞추기 열쇠: 공백과 글자 폭 차이를 무시한다 */
const key = (s: string) => s.normalize("NFKC").replace(/[\s「」『』]/g, "");

const WEEK = "(?:\\([^)]{1,4}\\))?";
const DATE = `(?:(\\d{4})[/年])?(\\d{1,2})[/月](\\d{1,2})日?${WEEK}\\s*(\\d{1,2}):(\\d{2})`;
const RANGE = new RegExp(`${DATE}\\s*[~〜～]\\s*${DATE}`);
const UNTIL = new RegExp(`(?:終了日(?:時)?\\s*[::]\\s*${DATE})|(?:${DATE}\\s*まで)`);

/** 공지에는 보통 연도가 없다. 게시일에 가까운 연도로 본다 */
function toTs(m: (string | undefined)[], postAt: number, isEnd: boolean): number {
  const [y, mo, d, h, mi] = m.map((x) => (x === undefined ? undefined : Number(x)));
  const posted = kstDate(postAt);
  let year = y ?? posted.getUTCFullYear();
  if (y === undefined && mo! < posted.getUTCMonth() + 1 - 6) year += 1;
  if (y === undefined && mo! > posted.getUTCMonth() + 1 + 6) year -= 1;
  return Date.UTC(year, mo! - 1, d!, h!, mi!, isEnd && mi === 59 ? 59 : 0) / 1000 - KST_OFFSET_SEC;
}

function readPeriod(line: string, postAt: number): NoticePeriod | null {
  const r = RANGE.exec(line);
  if (r) {
    const start = toTs(r.slice(1, 6), postAt, false);
    const end = toTs(r.slice(6, 11), postAt, true);
    return end > start ? { start, end } : null;
  }
  const u = UNTIL.exec(line);
  return u ? { start: null, end: toTs(u[1] !== undefined || u[2] !== undefined ? u.slice(1, 6) : u.slice(6, 11), postAt, true) } : null;
}

// ---------- 개최 공지 ----------

/** 개최 기간이 아닌 기간들의 이름표 */
const OTHER_PERIOD = /発生|受け?取|販売|登録|選択|集計|編成|マッチング|受付|解放|再開催|対象ガチャ|変更前|延長前|使用|交換|強化期間|スクラッチ|購入/;

/** 기간 앞에 끼는 고침 안내: 【12/22 18:00追記】, ○○の開催期間を延長しました。 */
const EDIT_NOTE = /^【[^】]*(?:追記|更新)】$|延長(?:いた)?しました。?$/;

/** 「開催期間」 아래의 기간들. 이름이 적힌 줄이 있으면 함께 준다 */
export function openingPeriods(n: OfficialNotice): { name: string | null; start: number; end: number }[] {
  const lines = toLines(n.message ?? "");
  const out: { name: string | null; start: number; end: number }[] = [];
  let open = false;
  let name: string | null = null;
  for (const line of lines) {
    const p = readPeriod(line, n.post_at);
    if (p && p.start !== null) {
      if (open) out.push({ name, start: p.start, end: p.end });
      name = null;
      continue;
    }
    if (/期間$/.test(line) && line.length <= 40) {
      open = /開催期間$/.test(line) && !OTHER_PERIOD.test(line);
      name = null;
    } else if (open && !EDIT_NOTE.test(line)) {
      // 기간 바로 앞의 가챠 이름 (여러 가챠를 한 공지에 알릴 때). 그 밖의 글이 나오면 기간 부분이 끝난 것이다
      if (/ガチャ」?$/.test(line) && line.length <= 60) name = line.replace(/^[・■\s]+/, "");
      else open = false;
    }
  }
  return out;
}

const laneOfName = (name: string): "train" | "support" => (/サポート|SSR/.test(name) ? "support" : "train");

/** 개최 공지에 나오는 이 가챠의 이름들. 본문은 다른 가챠 이름도 예로 들기 때문에 처음 나온 이름과 그 약칭만 쓴다 */
function gachaNames(n: OfficialNotice, lane: "train" | "support"): Set<string> {
  const mine = (names: string[]) => names.filter((x) => laneOfName(x) === lane);
  const named = mine(openingPeriods(n).flatMap((p) => (p.name ? [p.name] : [])));
  if (named.length) return new Set(named.map(key));
  const intro = toLines(n.message ?? "").slice(0, 12).join("\n");
  const first = mine([...intro.matchAll(/「([^「」\n]*ガチャ)」/g)].map((m) => m[1]))[0];
  if (first === undefined) return new Set(mine([...intro.matchAll(/([★☆]?[^\s「」、。から]*ガチャ)(?:が|を)?開催/g)].map((m) => m[1])).slice(0, 1).map(key));
  const short = intro.split(`「${first}」`)[1]?.match(/^\s*\(略称\s*[::]\s*「([^」]+)」/)?.[1];
  return new Set([first, ...(short ? [short] : [])].map(key));
}

// ---------- 일정 변경 공지 ----------

/** 여러 소식을 한꺼번에 적는 글(방송 요약·행사·상품)은 이름과 날짜를 잘못 짝짓기 쉬워 읽지 않는다 */
const NOT_CHANGE = /ぱかライブ|発表|EVENT|イベント出展|グッズ|不具合について/;
/** 이름 줄과 기간 줄 사이에 낄 수 있는 다른 글의 줄 수 (「延長前」「開催期間」 같은 이름표와 날짜는 세지 않는다) */
const MAX_GAP = 3;
/** 날짜만 적힌 줄. 이 날짜가 제목이고 가챠 이름이 그 아래에 이어질 수 있다 */
const DATE_ONLY = new RegExp(`^[・■▼●◆]?\\s*${DATE}\\s*まで$`);

type Change = NoticePeriod & { names: string[]; postAt: number };

/** "연장"·"재개"처럼 일정을 바꿨다고 밝힌 공지에서 이름과 새 기간의 짝을 읽는다 */
export function scheduleChanges(n: OfficialNotice): Change[] {
  if (NOT_CHANGE.test(n.title.normalize("NFKC"))) return [];
  const lines = toLines(n.message ?? "");
  const namesIn = (l: string) => [...l.matchAll(/[「『]([^「」『』]{2,60})[」』]/g)].map((m) => m[1]);
  // 이름 목록 줄: ・「이름」, ▼이름 처럼 이름만 적힌 줄
  const isNameLine = (l: string) => /^[・■▼●◆]?\s*(?:\S{0,14})[「『]/.test(l) && !/[。]/.test(l);
  const out: Change[] = [];
  let names: string[] = [];
  let consumed = false;
  let gap = 0;
  let before = false;
  let other = false;
  // 날짜가 제목이고 이름이 그 아래에 적히는 묶음인지
  let dateFirst = false;
  // 변경을 밝힌 말이 나온 묶음(▼·■ 제목 단위)만 본다
  let changed = /延長|日程|延期|再開/.test(n.title);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^▼|について$/.test(line)) {
      names = [];
      consumed = false;
      other = false;
      before = false;
      dateFirst = false;
      changed = /延長|日程|延期|再開/.test(n.title);
    }
    if (/延長前|変更前/.test(line)) before = true;
    if (/延長後|変更後/.test(line)) before = false;
    if (/延長(?!後の)|日程|延長後|変更後|サービス再開後/.test(line)) changed = true;
    const period = readPeriod(line, n.post_at);
    if (!period) {
      if (/期間$|期限$/.test(line)) other = OTHER_PERIOD.test(line) || /期限/.test(line);
      // "「○○」の開催期間を延長しました。"처럼 문장으로 시작하고 날짜는 아래에 적는 공지
      const sentence = /延長|再開/.test(line) && namesIn(line).length > 0;
      if (sentence) {
        names = [];
        dateFirst = false;
      }
      if (sentence || (isNameLine(line) && !dateFirst)) {
        if (consumed) names = [];
        consumed = false;
        names.push(...namesIn(line));
        gap = 0;
      } else if (!/(?:期間|前|後)[::]?$/.test(line)) gap++;
      continue;
    }
    if (before || other || OTHER_PERIOD.test(line.replace(/延長後|変更後/g, "")) || !changed) continue;
    let mine = namesIn(line);
    if (DATE_ONLY.test(line) && i + 1 < lines.length && isNameLine(lines[i + 1])) {
      const prev = lines[i - 1] ?? "";
      dateFirst ||= names.length === 0 || (/以下|下記|次の/.test(prev) && !isNameLine(prev));
    } else dateFirst = false;
    if (mine.length === 0 && (dateFirst || /以下|下記|次の/.test(line))) {
      for (let j = i + 1; j < lines.length && isNameLine(lines[j]) && !readPeriod(lines[j], n.post_at); j++) mine.push(...namesIn(lines[j]));
    }
    if (mine.length === 0 && gap <= MAX_GAP) mine = names;
    consumed = true;
    if (mine.length) out.push({ ...period, names: mine.map(key), postAt: n.post_at });
  }
  return out;
}

// ---------- 일정에 맞추기 ----------

const later = (end: number, from: number) => end > from + HOUR && end <= from + MAX_MOVE;

/** 공식 공지에서 종료일이 늦춰진 가챠: 가챠 ID → 새 종료 시각 */
export function extendedGachaEnds(news: OfficialNotice[], gachas: NoticeGacha[]): Record<number, number> {
  const byId = new Map(news.map((n) => [n.announce_id, n]));
  const named = gachas.flatMap((g) => {
    const notice = g.announce === null ? undefined : byId.get(g.announce);
    return notice ? [{ g, notice, names: gachaNames(notice, g.lane) }] : [];
  });
  const out: Record<number, number> = {};
  for (const { g, notice } of named) {
    const same = openingPeriods(notice).filter((p) => Math.abs(p.start - g.start) <= HOUR && (p.name === null || laneOfName(p.name) === g.lane));
    const ends = [...new Set(same.map((p) => p.end))];
    if (ends.length === 1 && later(ends[0], g.end)) out[g.id] = ends[0];
  }
  for (const n of [...news].sort((a, b) => a.post_at - b.post_at)) {
    for (const c of scheduleChanges(n)) {
      for (const name of c.names) {
        // 이름이 같은 가챠(「ピックアップ プリティーダービーガチャ」 등)는 공지 때 열려 있던 가장 최근 것으로 본다
        const hit = named
          .filter((x) => x.names.has(name) && x.g.start <= c.postAt && (x.g.pending || x.g.end >= c.postAt - 3 * DAY_SEC))
          .sort((a, b) => Number(!!b.g.pending) - Number(!!a.g.pending) || b.g.start - a.g.start);
        if (!hit.length || (hit[1] && hit[1].g.start === hit[0].g.start)) continue;
        const { g } = hit[0];
        // 끝난 뒤 다시 여는 것(재개최)은 원래 기간의 연장이 아니다
        if (c.start !== null && c.start > g.end + 30 * DAY_SEC) continue;
        if (later(c.end, out[g.id] ?? g.end)) out[g.id] = c.end;
      }
    }
  }
  return out;
}

export type NoticeEventKind = "story" | "cm" | "loh" | "legend" | "masters" | "research" | "exam";
export type NoticeEvent = {
  key: string;
  kind: NoticeEventKind;
  start: number;
  end: number;
  /** 공지에서 찾을 이름: 스토리 이벤트 제목, 챔미 이름 등 */
  name: string | null;
  /** 레전드 레이스 상대 (일본어 캐릭터 이름)와 기간. 순서대로 */
  races?: { name: string; start: number; end: number }[];
};
export type EventPeriod = { start: number; end: number; races?: { start: number; end: number }[] };

const TITLE: Record<NoticeEventKind, RegExp> = {
  story: /ストーリーイベント/,
  cm: /チャンピオンズミーティング/,
  loh: /リーグ ?オブ ?ヒーローズ/,
  legend: /レジェンドレース/,
  masters: /マスターズチャレンジ/,
  research: /アグネスタキオンの因子研究/,
  exam: /トレーナー技能試験/,
};
const NOT_OPENING = /終了|迫る|お申込み|アーカイブ|編成|選択|不具合|お詫び|お知らせ/;

/** 공식 공지에서 일정이 바뀐 이벤트: 이벤트 key → 새 기간 */
export function movedEvents(news: OfficialNotice[], events: NoticeEvent[]): Record<string, EventPeriod> {
  const out: Record<string, EventPeriod> = {};
  const near = (p: { start: number; end: number }, e: NoticeEvent) => Math.abs(p.start - e.start) <= MAX_MOVE && p.end - p.start <= (e.end - e.start) + MAX_MOVE;
  const set = (e: NoticeEvent, p: EventPeriod) => {
    if (Math.abs(p.start - e.start) < HOUR && Math.abs(p.end - e.end) < HOUR) delete out[e.key];
    else out[e.key] = p;
  };
  for (const n of [...news].sort((a, b) => a.post_at - b.post_at)) {
    const title = n.title.normalize("NFKC");
    const text = key(toLines(n.message ?? "").join(""));
    const kind = (Object.keys(TITLE) as NoticeEventKind[]).find((k) => TITLE[k].test(title));
    if (kind && /開催/.test(title) && !NOT_OPENING.test(title)) {
      const periods = openingPeriods(n);
      const mine = events.filter((e) => e.kind === kind);
      if (!periods.length) continue;
      if (kind === "legend") {
        // 상대 이름이 모두 나오고 기간 수가 같은 공지. 같은 상대가 다시 나올 수 있어 가장 가까운 회차로 본다
        const e = mine
          .filter((x) => x.races?.length === periods.length && x.races.every((r) => text.includes(key(r.name))) && near({ start: periods[0].start, end: periods.at(-1)!.end }, x))
          .sort((a, b) => Math.abs(a.start - periods[0].start) - Math.abs(b.start - periods[0].start))[0];
        if (e) set(e, { start: periods[0].start, end: periods.at(-1)!.end, races: periods.map(({ start, end }) => ({ start, end })) });
      } else {
        const p = periods[0];
        // 이름이 하나뿐인 스토리 이벤트는 시작일이 옮겨져도 알 수 있다. 나머지는 시작일이 같은 회차의 종료일만 고친다
        const e = mine.find((x) => (kind === "story" ? x.name !== null && key(title).includes(key(x.name)) && near(p, x) : Math.abs(x.start - p.start) <= HOUR));
        if (e) set(e, { start: p.start, end: p.end });
      }
      continue;
    }
    for (const c of scheduleChanges(n)) {
      for (const e of events) {
        const race = e.kind === "legend" ? (e.races ?? []).findIndex((r) => c.names.includes(key(`VS${r.name}`))) : -1;
        // 이미 끝난 회차는 건드리지 않는다. 레전드 레이스는 상대 이름으로 회차를 알 수 있어, 점검으로 못 연 지난 일정도 본다
        if (e.end < c.postAt - (race >= 0 ? 45 : 7) * DAY_SEC) continue;
        if (race >= 0) {
          if (c.start === null) continue;
          const races = (out[e.key]?.races ?? e.races!).map(({ start, end }) => ({ start, end }));
          races[race] = { start: c.start, end: c.end };
          const p = { start: Math.min(...races.map((r) => r.start)), end: Math.max(...races.map((r) => r.end)), races };
          if (near(p, e)) set(e, p);
          continue;
        }
        if (e.name === null || !c.names.some((x) => x === key(e.name!))) continue;
        // 같은 이름으로 되풀이되는 이벤트는 남은 회차가 하나일 때만 바꾼다
        if (events.filter((x) => x.kind === e.kind && x.name === e.name && x.end >= c.postAt - 7 * DAY_SEC).length > 1) continue;
        const start = c.start ?? out[e.key]?.start ?? e.start;
        if (c.end > start && near({ start, end: c.end }, e)) set(e, { start, end: c.end });
      }
    }
  }
  return out;
}
