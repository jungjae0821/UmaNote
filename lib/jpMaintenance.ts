/** 일본 공식 공지에서 게임 전체 점검의 시작·종료·재개 목표를 읽는다 */
import type { OfficialNotice } from "./jpGacha.ts";
import type { MaintenanceWindow } from "./maintenanceStatus.ts";
import { DAY_SEC, KST_OFFSET_SEC, kstDate } from "./dates.ts";

/** 게임은 할 수 있는 점검: 고객지원 페이지, 계정 연동, 육성·가챠 등 일부 기능 */
const PARTIAL = /サポートページ|連携|機能|ガチャ|ショップ|\[(?!重要|緊急|追記)[^\]]+\]/;
/** 점검을 알리는 글이 아닌 것 */
const NOT_NOTICE = /お詫び|補填|補てん|配布|不具合について/;

const plain = (html: string) =>
  html
    .replace(/<br\s*\/?>|<\/?(?:h\d|p|div|li|tr|td|th)(?:\s[^>]*)?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .normalize("NFKC")
    .replace(/[〜～]/g, "~")
    .replace(/[^\S\n]+/g, " ");

const DATE = String.raw`(\d{1,2})(?:/|月)(\d{1,2})日?(?:\s*\([^)]{1,3}\))?`;
const TIME = String.raw`(\d{1,2}):(\d{2})(?:\s*(?:頃|ごろ))?`;
const PERIOD = new RegExp(String.raw`メンテナンス(?:実施)?(?:期間|日時)\s*:?\s*${DATE}\s*${TIME}(?: *~ *(?:(?:${DATE} *)?${TIME})?)?`);
const SINCE = new RegExp(String.raw`${DATE}\s*(?:${TIME}\s*)?(?:より|から)[^。\n]{0,12}実施`);
// "再開後", "再開直後", "再開時から12/28 4:59まで"처럼 재개한 다음을 말하는 날짜는 재개 날짜가 아니다
const RESUME = String.raw`サービス(?:の|を)?再開(?!後|直後|時から|日から)`;
const RESUME_BEFORE = new RegExp(String.raw`${DATE}\s*(?:${TIME})?\s*】?\s*(?:の|に|より|から)?[、\s]*${RESUME}`, "g");
const RESUME_AFTER = new RegExp(String.raw`${RESUME}[^。\n\d]{0,15}${DATE}\s*(?:${TIME})?`, "g");
const DONE = /メンテナンス[^。\n]{0,40}終了(?:いたしました|致しました|しました|しております)|サービス(?:の提供)?[をは]?[^。\n]{0,20}再開(?:いたしました|致しました|しました|しております)/;
/** 점검에 대한 선물을 이미 게임으로 보냈다는 글. "お送りいたします"(보낼 예정)는 아니다 */
const GIFT_SENT = /お[贈送]り(?:いたしました|致しました|しました)/;

/** 공지에는 연도가 없다. 게시일에 가장 가까운 연도로 본다 */
function toTs(postAt: number, mo: string, d: string, h = "0", mi = "0"): number {
  const year = kstDate(postAt).getUTCFullYear();
  const at = (y: number) => Date.UTC(y, +mo - 1, +d, +h, +mi) / 1000 - KST_OFFSET_SEC;
  return [year - 1, year, year + 1].map(at).sort((a, b) => Math.abs(a - postAt) - Math.abs(b - postAt))[0];
}

const dayOf = (r: { ts: number; dayOnly: boolean }) => Math.floor((r.ts + KST_OFFSET_SEC - (r.dayOnly ? 1 : 0)) / DAY_SEC);

/** 재개 목표. 미정이라고 적혔으면 null, 재개 얘기가 없으면 undefined */
function resumeAt(text: string, postAt: number): MaintenanceWindow["resume"] {
  if (/再開[^。\n]{0,25}(?:未定|見送)/.test(text)) return null;
  // 미뤄지면 예전 날짜가 글에 남을 수 있어 가장 늦은 날짜를 쓴다. 같은 날이면 시각이 적힌 쪽이 먼저다
  const found = [...text.matchAll(RESUME_BEFORE), ...text.matchAll(RESUME_AFTER)].map((m) =>
    m[3] === undefined ? { ts: toTs(postAt, m[1], m[2]) + DAY_SEC, dayOnly: true } : { ts: toTs(postAt, m[1], m[2], m[3], m[4]), dayOnly: false },
  );
  return found.sort((a, b) => dayOf(b) - dayOf(a) || Number(a.dayOnly) - Number(b.dayOnly) || b.ts - a.ts)[0];
}

/** 공지에 적힌 서비스 재개 날짜(일 번호). 미정이거나 적혀 있지 않으면 null */
export function resumeDay(message: string, postAt: number): number | null {
  const r = resumeAt(plain(message), postAt);
  return r ? dayOf(r) : null;
}

const newsUrl = (id: number) => `https://umamusume.jp/news/detail?id=${id}`;

/** 끝났다는 글이 없는 전체 점검들. 점검 공지가 있는데 언제 시작하는지 하나도 못 읽었으면 null (확인 불가) */
export function jpMaintenanceWindows(news: OfficialNotice[]): MaintenanceWindow[] | null {
  const items = news
    .map((n) => ({ n, title: n.title.normalize("NFKC"), text: plain(n.message ?? "") }))
    .filter((x) => /メンテナンス|サービス.*再開/.test(x.title) && !PARTIAL.test(x.title));
  const doneAt = items.filter((x) => DONE.test(x.text)).map((x) => x.n);
  // 재개 시각은 점검 공지가 아니라 뒤에 올린 보상 안내 등에 적히기도 한다. 재개를 말한 가장 새 글을 따른다
  const newest = [...items].sort((a, b) => b.n.post_at - a.n.post_at || b.n.announce_id - a.n.announce_id);
  const latestResume = (since: number) => {
    for (const { n, text } of newest) {
      const r = n.post_at >= since ? resumeAt(text, n.post_at) : undefined;
      if (r !== undefined) return r;
    }
    return null;
  };
  // 종료 공지 없이 여는 때가 있다. 예고한 재개 시각 뒤에 점검 선물을 보냈다는 글이 올라왔으면 열린 것으로 본다
  const gifts = news.filter((n) => /メンテナンス/.test(n.message ?? "") && GIFT_SENT.test(plain(n.message ?? "")));
  const out: MaintenanceWindow[] = [];
  let unread = false;
  for (const { n, title, text } of items) {
    if (!/メンテナンス/.test(title) || NOT_NOTICE.test(title) || DONE.test(text)) continue;
    const p = PERIOD.exec(text);
    const since = p ? null : (SINCE.exec(title) ?? SINCE.exec(text));
    if (!p && !since) {
      // 비슷한 때 끝났다는 글이 있으면 그 점검의 딸린 공지로 본다
      unread ||= !doneAt.some((d) => Math.abs(d.post_at - n.post_at) < 7 * DAY_SEC);
      continue;
    }
    const startTs = p ? toTs(n.post_at, p[1], p[2], p[3], p[4]) : toTs(n.post_at, since![1], since![2], since![3], since![4]);
    // 종료를 따로 올린 글로 알린 경우
    if (doneAt.some((d) => d.post_at > Math.max(startTs, n.post_at))) continue;
    let endTs: number | null = null;
    if (p?.[7] !== undefined) {
      endTs = toTs(n.post_at, p[5] ?? p[1], p[6] ?? p[2], p[7], p[8]);
      if (endTs <= startTs) endTs += DAY_SEC;
    }
    const resume = endTs === null ? latestResume(n.post_at) : null;
    if (resume && gifts.some((g) => g.post_at >= resume.ts)) continue;
    out.push({ startTs, endTs, resume, url: newsUrl(n.announce_id) });
  }
  return unread && out.length === 0 ? null : out;
}
