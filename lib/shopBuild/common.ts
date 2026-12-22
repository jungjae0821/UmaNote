// 상품정보 만들기가 같이 쓰는 도구: 날짜, 공지 글자, 일본어 이름 → 한국어, 카드 이름표, 시트 CSV
import type { Lane } from "../gametora.ts";
import { dayFromTimestamp, dayFromYmd, DAY_SEC, kstDate } from "../dates.ts";

export const GAP = 476;
/** 한국서버 출시일. gametora 한국 자료의 상설 가챠 시작일은 이보다 앞선 임시값이다 */
export const KR_LAUNCH = dayFromYmd(2022, 6, 20);
export const SHEET = "https://docs.google.com/spreadsheets/d/19NUeKGgrOprVmuYos0m6I6Bx0Q_JqtHi6aLGqnlLnvA";
export const PACKAGE_GID = 1644730112;
export const noticeUrl = (id: number) => `https://umamusume.jp/news/detail?id=${id}`;

/** 타임스탬프(초) → 한국 날짜 일 번호. lib/shop.server.ts도 쓴다 */
export const dayOfTs = dayFromTimestamp;
export const dayOfYmd = dayFromYmd;
export const z2h = (s: string) => s.normalize("NFKC");
export const ymd = (s: string) => {
  const [y, m, d] = s.split("/").map(Number);
  return dayOfYmd(y, m, d);
};
/** 일본 날짜(YYYY/M/D) → 한국 기준 날짜 글자 (서버 간격 476일을 더한다). 범위 글은 한국 기준으로 보여 준다 */
export const krYmd = (s: string) => {
  const d = new Date((ymd(s) + GAP) * DAY_SEC * 1000);
  return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

/** 공지 HTML → 글자 */
export const plain = (html: string) =>
  html
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t　]+/g, " ");

/** 연도 없이 적힌 판매 시작 달의 연도. 게시일에 가까운 쪽으로 본다 (12월 공지의 1월 판매는 다음 해, 1월 공지의 12월 판매는 지난해) */
export function saleYear(postAt: number, month: number): number {
  const posted = kstDate(postAt);
  const diff = month - (posted.getUTCMonth() + 1);
  return posted.getUTCFullYear() + (diff < -6 ? 1 : diff > 6 ? -1 : 0);
}

export type Notice = { id: number; title: string; text: string; postAt?: number };

// ---------- 일본어 이름 → 한국어 ----------
const KO: [string | RegExp, string][] = [
  [/(\d{4})年/g, "$1년 "],
  [/第(\d+)R/g, " 제$1R"],
  [/第(\d+)弾/g, " 제$1탄"],
  ["1年目/2年目リリース", "1·2년 차 출시"],
  ["リリース年別", "출시 연도별"],
  ["リリース時期別", "출시 시기별"],
  ["スタートダッシュガチャ", "스타트 대시 가챠"],
  ["新春ガチャ", "신춘 가챠"],
  ["TVアニメ第3期放送記念ガチャ", "TV 애니메이션 3기 방송 기념 가챠"],
  ["TVアニメ3期放送記念ガチャ", "TV 애니메이션 3기 방송 기념 가챠"],
  ["劇場版『ウマ娘』公開記念ガチャ", "극장판 우마무스메 개봉 기념 가챠"],
  ["夏休みガチャ", "여름방학 가챠"],
  ["クリスマスガチャ", "크리스마스 가챠"],
  ["巳年ガチャ", "뱀의 해 가챠"],
  ["午年ガチャ", "말의 해 가챠"],
  ["未年ガチャ", "양의 해 가챠"],
  ["新育成シナリオ応援ガチャ", "신규 육성 시나리오 응원 가챠"],
  ["凱旋門賞ガチャ", "개선문상 가챠"],
  ["ライブ記念ガチャ", " 라이브 기념 가챠"],
  ["ライブガチャ", " 라이브 가챠"],
  ["賢さガチャ", "지능 가챠"],
  ["スピードガチャ", "스피드 가챠"],
  ["スタミナガチャ", "스태미나 가챠"],
  ["パワーガチャ", "파워 가챠"],
  ["根性ガチャ", "근성 가챠"],
  ["ガチャ", " 가챠"],
];
export const toKo = (s: string) => {
  let out = z2h(s);
  for (const [from, to] of KO) out = typeof from === "string" ? out.split(from).join(to) : out.replace(from, to);
  return out.replace(/\s+/g, " ").replace(/\s+가챠/g, " 가챠").trim();
};

/** 확정 가챠 공지 제목 → 레인별 한국어 이름 */
export function confirmedName(title: string, lane: Lane): string {
  let t = z2h(title).replace(/開催!?$/, "").trim();
  const prefix = lane === "train" ? "★3 확정" : "SSR 확정";
  // 「トゥインクルコレクション プリティーダービーガチャとSSR確定賢さガチャ」 → 확정 가챠 부분만
  const twinkle = t.match(/と(SSR確定\S+ガチャ)$/);
  if (twinkle) t = twinkle[1];
  // 「★3確定〇〇」と「SSR確定〇〇」
  const pair = t.match(/「(★3確定[^」]+)」と「(SSR確定[^」]+)」/);
  if (pair) t = lane === "train" ? pair[1] : pair[2];
  t = t.replace(/「★3確定」「SSR確定」/, " ").replace(/^★3確定\s*/, "").replace(/^SSR確定\s*/, "");
  return `${prefix} ${toKo(t)}`.replace(/\s+/g, " ").trim();
}

// ---------- 카드 이름표 ----------
export type CardTables = {
  /** `${lane}:${제목|이름}` → 카드 ID */
  cardIds: Map<string, number>;
  /** 일본어 캐릭터 이름 → 캐릭터 ID */
  charIds: Map<string, number>;
};
type RawCard = { card_id?: number; support_id?: number; char_id?: number; title_jp?: string; title_ja?: string; name_jp?: string };

const nameKey = (lane: Lane, title: string, name: string) => `${lane}:${z2h(`${title}|${name}`).replace(/[[\]\s]/g, "")}`;

export function cardTables(charCards: RawCard[], supportCards: RawCard[]): CardTables {
  const cardIds = new Map<string, number>();
  for (const c of charCards) if (c.card_id && c.title_jp && c.name_jp) cardIds.set(nameKey("train", c.title_jp, c.name_jp), c.card_id);
  for (const c of supportCards) if (c.support_id && c.title_ja && c.name_jp) cardIds.set(nameKey("support", c.title_ja, c.name_jp), c.support_id);
  const charIds = new Map<string, number>();
  for (const c of charCards) if (c.name_jp && c.char_id) charIds.set(z2h(c.name_jp), c.char_id);
  return { cardIds, charIds };
}

/** [의상]이름 → 카드 ID. 못 찾으면 null */
export function idOf(t: CardTables, lane: Lane, full: string): number | null {
  const m = z2h(full.trim()).match(/^\[(.+)\](.+)$/);
  return m ? t.cardIds.get(nameKey(lane, m[1], m[2])) ?? null : null;
}

// ---------- 보상 시트 CSV ----------
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
export const sheetDay = (s: string) => {
  const m = s.match(/(\d{2})\.\s*(\d{2})\.\s*(\d{2})/);
  return m ? dayOfYmd(2000 + Number(m[1]), Number(m[2]), Number(m[3])) : null;
};

/** 상품 출처 주소의 공지 번호 (스냅샷이 이미 읽은 공지를 다시 읽지 않으려고) */
export const announceOfUrl = (url: string): number | null => {
  const m = url.match(/umamusume\.jp\/news\/detail\?id=(\d+)/);
  return m ? Number(m[1]) : null;
};
