// 상품정보(선택권·확정 가챠)와 셀렉트 스텝업을 공지·시트·gametora 자료에서 만드는 순수 함수.
// scripts/sync-shop.mjs(스냅샷)와 lib/shop.server.ts(0시·6시·12시·18시 자동 갱신)가 같이 쓴다. 네트워크·파일은 다루지 않는다
import type { ShopItem, StepUp } from "./shop.ts";
import type { ScopeRule } from "./shopScope.ts";
import type { Lane, SupportType } from "./gametora.ts";
import type { StepBonus } from "./stepUp.ts";
import { jewelPackPrice, type JewelPackSale } from "./calcOptions.ts";

export const GAP = 476;
const DAY = 86_400;
const UTC9 = 9 * 3600;
/** 한국서버 출시일. gametora 한국 자료의 상설 가챠 시작일은 이보다 앞선 임시값이다 */
const KR_LAUNCH = Math.floor(Date.UTC(2022, 5, 20) / 86_400_000);
export const SHEET = "https://docs.google.com/spreadsheets/d/19NUeKGgrOprVmuYos0m6I6Bx0Q_JqtHi6aLGqnlLnvA";
export const PACKAGE_GID = 1644730112;
export const noticeUrl = (id: number) => `https://umamusume.jp/news/detail?id=${id}`;

export const dayOfTs = (ts: number) => Math.floor((ts + UTC9) / DAY);
const dayOfYmd = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / (DAY * 1000));
const z2h = (s: string) => s.normalize("NFKC");
export const ymd = (s: string) => {
  const [y, m, d] = s.split("/").map(Number);
  return dayOfYmd(y, m, d);
};
/** 일본 날짜(YYYY/M/D) → 한국 기준 날짜 글자 (서버 간격 476일을 더한다). 범위 글은 한국 기준으로 보여 준다 */
const krYmd = (s: string) => {
  const d = new Date((ymd(s) + GAP) * DAY * 1000);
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
const toKo = (s: string) => {
  let out = z2h(s);
  for (const [from, to] of KO) out = typeof from === "string" ? out.split(from).join(to) : out.replace(from, to);
  return out.replace(/\s+/g, " ").replace(/\s+가챠/g, " 가챠").trim();
};

/** 확정 가챠 공지 제목 → 레인별 한국어 이름 */
function confirmedName(title: string, lane: Lane): string {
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
function idOf(t: CardTables, lane: Lane, full: string): number | null {
  const m = z2h(full.trim()).match(/^\[(.+)\](.+)$/);
  return m ? t.cardIds.get(nameKey(lane, m[1], m[2])) ?? null : null;
}

// ---------- 선택권 ----------
/** to = 이 날까지 가챠로 출시된 카드, exclude = 「交換対象外」 ★3 ([의상]이름), sale = 일본 판매 [시작일, 끝나는 날(4:59)], notice = 범위 공지 */
export type SelectScopeDef = { to: string; exclude?: string[]; notice: number; sale?: [string, string] };

const JP = "[王者の喊声]ジャングルポケット", GD = "[Regina dei fiori]ジェンティルドンナ", OF = "[総攬]オルフェーヴル", SL = "[緋想の誓衣]スティルインラブ", OG = "[シンデレラグレイ]オグリキャップ", SG = "[Sunlit Outsider]ステイゴールド", AE = "[The Changer]アーモンドアイ";

/**
 * 회차별 고를 수 있는 범위. 일본 공식 공지(판매·캠페인 공지)에 적힌 그대로이고, 유료 팩과 기념 미션 보상은 이름이 같은 같은 선택권이다.
 * 하프 애니버서리는 범위를 적은 공지가 없다. 이후 회차는 parseSelectNotices가 최신 공지에서 읽는다
 */
export const BASE_SELECT_SCOPE: Record<string, SelectScopeDef> = {
  "1주년|train": { to: "2021/12/31", notice: 641 },
  "1주년|support": { to: "2021/12/31", notice: 641 },
  "2주년|train": { to: "2022/12/31", notice: 1194 },
  "2주년|support": { to: "2022/12/31", notice: 1194 },
  "2.5주년|train": { to: "2023/7/31", notice: 1474 },
  "2.5주년|support": { to: "2023/7/31", notice: 1474 },
  "3주년|train": { to: "2024/1/31", notice: 1795 },
  "3주년|support": { to: "2024/1/31", notice: 1795 },
  // ★3은 2024/6/13·8/24 가챠 공지의 「この日以降に登場する★3引換券の交換対象外」를 적용
  "3.5주년|train": { to: "2024/7/31", exclude: [JP, GD], notice: 2098, sale: ["2024/8/24", "2024/10/1"] },
  // 처음 공지는 2024/7/31이었지만 게임 안 설정(2024/8/14)을 그대로 사양으로 한다는 정정 공지
  "3.5주년|support": { to: "2024/8/14", notice: 2099, sale: ["2024/8/24", "2024/10/1"] },
  "4주년|train": { to: "2025/1/31", exclude: [JP, GD], notice: 2399, sale: ["2025/2/24", "2025/4/1"] },
  "4주년|support": { to: "2025/1/31", notice: 2399, sale: ["2025/2/24", "2025/4/1"] },
  "4.5주년|train": { to: "2025/7/31", exclude: [JP, GD, OF], notice: 2709, sale: ["2025/8/24", "2025/9/30"] },
  "4.5주년|support": { to: "2025/7/31", notice: 2709, sale: ["2025/8/24", "2025/9/30"] },
  "5주년|train": { to: "2026/1/31", exclude: [JP, GD, OF, SL, OG, SG], notice: 3088, sale: ["2026/2/24", "2026/3/31"] },
  "5주년|support": { to: "2026/1/31", notice: 3088, sale: ["2026/2/24", "2026/3/31"] },
  // WebStore 공지(3399)는 2025/7/31로 적었지만 게임 안 캠페인 공지(3407)와 ぱかライブ 요약(3415)은 2026/7/31
  "5.5주년|train": { to: "2026/7/31", exclude: [JP, GD, OF, SL, OG, SG, AE], notice: 3407, sale: ["2026/8/24", "2026/9/30"] },
  "5.5주년|support": { to: "2026/7/31", notice: 3407, sale: ["2026/8/24", "2026/9/30"] },
};

/** "6th" → "6주년", "5.5th" → "5.5주년" */
const annivKo = (s: string) => `${s.replace(/(st|nd|rd|th)$/, "")}주년`;

/**
 * 최신 공지에서 새 주년 선택권의 범위를 읽는다. 게임 안 캠페인 공지의 「X Anniversary ★3引換券」で引き換えができる…は、YYYY/M/Dまでに…」,
 * 같은 공지의 판매 기간, WebStore 공지의 「交換対象外」 ★3 목록을 쓴다. 이미 아는 회차(BASE)는 건드리지 않는다
 */
export function parseSelectNotices(notices: Notice[], known: Record<string, SelectScopeDef> = BASE_SELECT_SCOPE): Record<string, SelectScopeDef> {
  const out: Record<string, SelectScopeDef> = {};
  const excludes: Record<string, string[]> = {};
  const sorted = notices.slice().sort((a, b) => a.id - b.id);
  for (const n of sorted) {
    const t = z2h(n.text);
    const year = n.postAt ? new Date((n.postAt + UTC9) * 1000).getUTCFullYear() : null;
    const sale = t.match(/販売期間\s*(\d+)\/(\d+)\s*12:00\s*~\s*(\d+)\/(\d+)\s*4:59/);
    for (const m of t.matchAll(/「([\d.]+(?:st|nd|rd|th)) Anniversary (★3|SSR)引換券」で引き換えができる(?:育成ウマ娘|サポートカード)は、(\d{4}\/\d+\/\d+)までに/g)) {
      const key = `${annivKo(m[1])}|${m[2] === "★3" ? "train" : "support"}`;
      if (known[key]) continue;
      const def: SelectScopeDef = { to: m[3], notice: n.id };
      if (sale && year) {
        const [, sm, sd, em, ed] = sale.map(Number);
        def.sale = [`${year}/${sm}/${sd}`, `${em < sm ? year + 1 : year}/${em}/${ed}`];
      }
      // 같은 회차를 여러 공지가 적으면 게임 안 캠페인 공지(판매 기간이 있는 쪽)를 쓴다
      if (!out[key] || (def.sale && !out[key].sale)) out[key] = { ...def, exclude: out[key]?.exclude };
    }
    for (const m of t.matchAll(/「([\d.]+(?:st|nd|rd|th)) Anniversary ★3引換券」の交換対象外です。\s*\n([\s\S]*?)(?:\n\s*\n|\n[^・\n])/g)) {
      const names = m[2].split("\n").map((l) => l.trim().replace(/^・/, "")).filter((l) => /^\[.+\].+$/.test(l));
      if (names.length) excludes[`${annivKo(m[1])}|train`] = names;
    }
  }
  for (const [key, names] of Object.entries(excludes)) if (out[key]) out[key].exclude = names;
  return out;
}

type SelectExtra = { scope: string | null; rules: ScopeRule[] | null; url: string | null; sale: { startJp: number; endJp: number } | null };

function selectScope(defs: Record<string, SelectScopeDef>, t: CardTables | null, anniv: string, lane: Lane): SelectExtra {
  const x = defs[`${anniv}|${lane}`];
  if (!x) return { scope: null, rules: null, url: null, sale: null };
  const top = lane === "train" ? "★3" : "SSR";
  const exclude = t ? (x.exclude ?? []).map((n) => idOf(t, lane, n)).filter((id): id is number => id !== null) : [];
  const scope = `${krYmd(x.to)}까지 가챠로 출시된 ${top}${x.exclude ? ` (${x.exclude.length}종 제외)` : ""}`;
  // 4:59에 끝나서 실제 마지막 판매일은 그 전날이다
  const sale = x.sale ? { startJp: ymd(x.sale[0]), endJp: ymd(x.sale[1]) - 1 } : null;
  return { scope, rules: [{ label: null, from: null, to: ymd(x.to), exclude, note: null }], url: noticeUrl(x.notice), sale };
}

function csvRows(text: string): string[][] {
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
const sheetDay = (s: string) => {
  const m = s.match(/(\d{2})\.\s*(\d{2})\.\s*(\d{2})/);
  return m ? dayOfYmd(2000 + Number(m[1]), Number(m[2]), Number(m[3])) : null;
};

/** 보상 시트 `패키지(선택권,흑우팩)` 탭 CSV → 유료 선택권 팩 */
export function paidSelectFromCsv(text: string, defs: Record<string, SelectScopeDef>, t: CardTables | null): ShopItem[] {
  const items: ShopItem[] = [];
  for (const r of csvRows(text)) {
    const [a, b, name, jewels] = r;
    const m = name?.match(/^(.+주년) 기념 (3성|SSR) 선택권\((.+)\)$/);
    if (!m) continue;
    const startJp = sheetDay(a);
    const startKr = sheetDay(b);
    if (startJp === null || startKr === null) continue;
    const lane: Lane = m[2] === "3성" ? "train" : "support";
    const extra = selectScope(defs, t, m[1], lane);
    items.push({
      id: `paid-select-${lane}-${startJp}-${m[3]}`,
      lane,
      kind: "select",
      paid: true,
      name: `${m[1]} 기념 ${lane === "train" ? "★3" : "SSR"} 선택권`,
      how: `${m[3]} 패키지 (쥬얼 ${jewels}개 포함, 1회 구매)`,
      // 판매 기간을 공지로 확인한 회차는 일본 판매 기간에 서버 간격(476일)을 더한다. 아니면 시트의 한국 시작일만
      startJp: extra.sale?.startJp ?? startJp,
      endJp: extra.sale?.endJp ?? null,
      startKr: extra.sale ? extra.sale.startJp + GAP : startKr,
      endKr: extra.sale ? extra.sale.endJp + GAP : null,
      krConfirmed: false,
      count: 1,
      scope: extra.scope,
      rules: extra.rules,
      url: extra.url ?? `${SHEET}/edit#gid=${PACKAGE_GID}`,
      sourceLabel: extra.url ? "일본 공식 공지" : "보상 시트",
    });
  }
  return items;
}

/** 판매 기간을 공지에서 찾지 못한 흑우팩의 판매 일수. 지금까지 판매는 21~64일이고 대부분 한 달 남짓이다 */
const PACK_DEFAULT_DAYS = 30;

/** 일본 공식 공지에서 읽은 흑우팩 판매 기간. endJp는 마지막 판매일(끝나는 날 4:59의 전날) */
export type PackPeriod = {
  jewels: number;
  /** 구매 가능 횟수 (「N回限定」) */
  count: number;
  /** 상품 이름의 판매 묶음 부분 (예: 「5.5th Anniv.記念」, 「新育成シナリオ公開記念」) */
  label: string;
  startJp: number;
  endJp: number;
  notice: number;
};

/**
 * 일본 공식 공지 → 흑우팩 판매 기간. 「N回限定 ジュエル M個」 다음에 나오는 「販売期間 M/D 12:00 ～ M/D 4:59」를 짝짓는다.
 * WebStore 한정 상품(「（有償ジュエル…」이 붙은 것)은 건너뛴다. 연도가 없으면 공지 연도, 끝 달이 시작 달보다 앞이면 다음 해로 본다
 */
export function parseJewelPackPeriods(notices: Notice[]): PackPeriod[] {
  const out: PackPeriod[] = [];
  for (const n of notices) {
    if (!n.postAt) continue;
    const year = new Date((n.postAt + UTC9) * 1000).getUTCFullYear();
    const t = z2h(n.text);
    for (const m of t.matchAll(/([^・\n]*?)\s*(\d+)回限定\s*ジュエル\s*(\d+)個(?!\s*\((?:有償|WebStore))/g)) {
      const rest = t.slice(m.index! + m[0].length, m.index! + m[0].length + 400);
      const p = rest.match(/販売期間\s*(?:(\d{4})\/)?(\d+)\/(\d+)\s*12:00\s*~\s*(?:(\d{4})\/)?(\d+)\/(\d+)\s*4:59/);
      if (!p) continue;
      const [sy, sm, sd, ey, em, ed] = [p[1], p[2], p[3], p[4], p[5], p[6]].map((x) => (x ? Number(x) : null));
      const y1 = sy ?? (sm! > new Date((n.postAt + UTC9) * 1000).getUTCMonth() + 3 ? year - 1 : year);
      const y2 = ey ?? (em! < sm! ? y1 + 1 : y1);
      const label = m[1].replace(/^.*販売内容/, "").replace(/^[\s▼]+|\s+$/g, "");
      out.push({ jewels: Number(m[3]), count: Number(m[2]), label, startJp: dayOfYmd(y1, sm!, sd!), endJp: dayOfYmd(y2, em!, ed!) - 1, notice: n.id });
    }
  }
  return out;
}

/** 같은 판매인지: 쥬얼 수가 같고 시작일이 7일 안 (시트의 신년 판매는 1/1로 적혀 있지만 실제 시작은 12/26~27) */
const samePackSale = (a: { jewels: number; startJp: number }, b: { jewels: number; startJp: number }) => a.jewels === b.jewels && Math.abs(a.startJp - b.startJp) <= 7;

/** 일본 공지의 판매 묶음 이름 → 한국어 */
function packLabelKo(label: string): string {
  const s = z2h(label).trim();
  const anniv = s.match(/(\d(?:\.\d)?)(?:st|nd|rd|th)\s*Anniv/i);
  if (anniv) return `${anniv[1]}주년 기념`;
  if (/新育成シナリオ/.test(s)) return "새 시나리오 공개 기념";
  if (/ゆく年くる年|新年|年末年始/.test(s)) return "신년 기념";
  return s || "기간 한정";
}

/**
 * 보상 시트에 아직 없는 흑우팩을 일본 공식 공지로 만든다. 한국 날짜는 일본 날짜 + 476일 예상.
 * 한국에서 판 적 있는 크기(쥬얼 7,500·1,500개)만 넣고, 같은 판매를 적은 공지가 여럿이면 하나로 합친다
 */
export function packsFromPeriods(periods: PackPeriod[]): JewelPackSale[] {
  const out = new Map<string, JewelPackSale>();
  for (const p of periods) {
    if (jewelPackPrice(p.jewels) === null) continue;
    const id = `jewel-pack-${p.startJp}-${p.jewels}`;
    const prev = out.get(id);
    if (prev) {
      prev.count = Math.max(prev.count, p.count);
      continue;
    }
    out.set(id, { id, sale: packLabelKo(p.label), startJp: p.startJp, startKr: p.startJp + GAP, endKr: p.endJp + GAP, jewels: p.jewels, count: p.count, url: noticeUrl(p.notice) });
  }
  return [...out.values()];
}

/** primary에 extra 중 같은 판매가 없는 것만 더한다 (시트·앞선 자료가 우선) */
export function unionPacks(primary: JewelPackSale[], extra: JewelPackSale[]): JewelPackSale[] {
  const add = extra.filter((e) => !primary.some((p) => p.id === e.id || samePackSale(p, e)));
  return [...primary, ...add].sort((x, y) => x.startKr - y.startKr || y.jewels - x.jewels);
}

/** 시트 판매(끝나는 날을 공지로 붙임) + 시트에 없는 공지 판매 */
export function mergeJewelPacks(sheet: Omit<JewelPackSale, "endKr">[], periods: PackPeriod[], known: Map<string, number> = new Map()): JewelPackSale[] {
  return unionPacks(withPackEnds(sheet, periods, known), packsFromPeriods(periods));
}

/**
 * 판매마다 한국 마지막 판매일을 붙인다. 같은 크기 팩 중 시작일이 7일 안으로 가장 가까운 공지 기간을 쓰고
 * (시트의 신년 판매는 1/1로 적혀 있지만 실제 시작은 12/26~27), 한국 시작일에 일본 판매 일수를 더한다.
 * 공지에서 못 찾으면 known(이전 스냅샷)의 값을, 그것도 없으면 시작일 + 30일을 쓴다
 */
export function withPackEnds(sales: Omit<JewelPackSale, "endKr">[], periods: PackPeriod[], known: Map<string, number> = new Map()): JewelPackSale[] {
  return sales.map((s) => {
    const near = periods
      .filter((p) => samePackSale(p, s))
      .sort((a, b) => Math.abs(a.startJp - s.startJp) - Math.abs(b.startJp - s.startJp))[0];
    const endKr = near ? s.startKr + (near.endJp - near.startJp) : (known.get(s.id) ?? s.startKr + PACK_DEFAULT_DAYS - 1);
    return { ...s, endKr };
  });
}

/**
 * 보상 시트 `패키지(선택권,흑우팩)` 탭 F~J열 → 흑우팩 판매 목록 (끝나는 날은 withPackEnds로 붙인다).
 * 한 행이 팩 1회 구매라 같은 날·같은 이름 행 수가 구매 가능 횟수다. 쥬얼 수가 비어 있는 행(Cygames WebStore 한정)은 넣지 않는다.
 * 출처 URL은 판매 묶음의 첫 행에만 적혀 있어서 같은 묶음의 앞 행 URL을 이어 쓴다
 */
export function jewelPacksFromCsv(text: string): Omit<JewelPackSale, "endKr">[] {
  const sales = new Map<string, Omit<JewelPackSale, "endKr">>();
  const urlOf = new Map<string, string>();
  for (const r of csvRows(text)) {
    const [, , , , , a, b, name, jewels, note] = r;
    const m = name?.trim().match(/^(.+?)\s+(\d+)\s*쥬얼$/);
    if (!m) continue;
    const startJp = sheetDay(a ?? "");
    const startKr = sheetDay(b ?? "");
    const n = Number((jewels ?? "").replace(/[^\d]/g, ""));
    const label = m[1];
    const url = note?.match(/https?:\/\/\S+/)?.[0];
    if (url && !/webstore/i.test(note ?? "")) urlOf.set(label, url);
    if (startJp === null || startKr === null || !n || n !== Number(m[2])) continue;
    const id = `jewel-pack-${startJp}-${n}`;
    const prev = sales.get(id);
    if (prev) prev.count++;
    else sales.set(id, { id, sale: label, startJp, startKr, jewels: n, count: 1, url: urlOf.get(label) ?? `${SHEET}/edit#gid=${PACKAGE_GID}` });
  }
  return [...sales.values()].sort((x, y) => x.startKr - y.startKr || y.jewels - x.jewels);
}

// ---------- 무료 선택권·확정권 (기존 보상 자료, 화면에는 넣지 않고 스냅샷에만 남긴다) ----------
function eventKo(name: string) {
  return z2h(name)
    .replace(/\n/g, " ")
    .replace(/(\d+)万ダウンロード突破!.*$/, "$1만 다운로드 돌파 기념 선물")
    .replace(/「The Game Awards 2025」Best Mobile Game受賞記念プレゼント!/, "The Game Awards 2025 수상 기념 선물")
    .replace(/^이벤트 교환소 #\d+ · .*$/, "이벤트 교환소")
    .replace(/Half Anniversary/, "하프 애니버서리")
    .replace(/(\d(?:\.\d)?)(?:st|nd|rd|th) Anniversary/, "$1주년")
    .replace(/記念ミッション/, " 기념 미션 ")
    .replace(/第(\d+)弾/, "제$1탄")
    .replace(/\s+/g, " ")
    .trim();
}
function ticketKo(key: string): { lane: Lane; kind: "select" | "random"; name: string } | null {
  const k = z2h(key);
  let m = k.match(/^(.+?) SSR引換券$/);
  if (m) return { lane: "support", kind: "select", name: `${eventKo(m[1])} SSR 선택권` };
  m = k.match(/^SSRメイクデビューガチャ第(\d+)R$/);
  if (m) return { lane: "support", kind: "random", name: `SSR 확정 메이크 데뷔 가챠 제${m[1]}R 티켓` };
  m = k.match(/^★3メイクデビューガチャ第(\d+)R$/);
  if (m) return { lane: "train", kind: "random", name: `★3 확정 메이크 데뷔 가챠 제${m[1]}R 티켓` };
  return null;
}
type RewardRow = { id: string; name: string; startJp: number; endJp?: number | null; reference: string; specialTickets?: Record<string, number> };

export function freeTickets(rows: RewardRow[], defs: Record<string, SelectScopeDef>, t: CardTables | null): ShopItem[] {
  const items: ShopItem[] = [];
  for (const r of rows) {
    for (const [key, n] of Object.entries(r.specialTickets ?? {})) {
      const tk = ticketKo(key);
      if (!tk) continue;
      const anniv = tk.kind === "select" ? tk.name.match(/^(\d(?:\.\d)?주년)/)?.[1] : null;
      const sc = anniv ? selectScope(defs, t, anniv, tk.lane) : null;
      items.push({
        id: `free-${r.id}-${tk.lane}-${tk.kind}`,
        ...tk,
        paid: false,
        how: eventKo(r.name),
        startJp: r.startJp,
        endJp: r.endJp ?? null,
        startKr: r.startJp + GAP,
        endKr: r.endJp != null ? r.endJp + GAP : null,
        krConfirmed: false,
        count: n,
        scope: sc?.scope ?? null,
        rules: sc?.rules ?? null,
        url: sc?.url ?? r.reference,
        sourceLabel: sc?.url || r.reference.includes("umamusume.jp") ? "일본 공식 공지" : r.reference.includes("uma.guide") ? "uma.guide" : "GameTora",
      });
    }
  }
  return items;
}

// ---------- 확정 가챠 · 셀렉트 스텝업 ----------
const TYPE: Record<string, [SupportType, string]> = { スピード: ["speed", "스피드"], スタミナ: ["stamina", "스태미나"], パワー: ["power", "파워"], 根性: ["guts", "근성"], 賢さ: ["intelligence", "지능"] };

/**
 * 확정 가챠에서 나오는 ★3·SSR 범위 → { scope 글, rules }.
 * 변형이 여러 개(출시 연도별 등)면 문장마다 규칙 하나. 여름·크리스마스 의상, 애니 등장 캐릭터 "일부"처럼
 * 자료로 가를 수 없는 조건이면 rules를 비워 글로만 보여 준다. startJp = 가챠 시작일(캐릭터 지정 가챠의 출시 기준)
 */
function confirmedScope(text: string, lane: Lane, startJp: number, tb: CardTables): { scope: string | null; rules: ScopeRule[] | null } {
  const t = z2h(text);
  const texts: string[] = [];
  const rules: ScopeRule[] = [];
  let listable = true;
  const unit = lane === "train" ? "명" : "장";
  const push = (text1: string, rule: ScopeRule) => {
    if (texts.includes(text1)) return;
    texts.push(text1);
    rules.push(rule);
  };
  // 1) 「★3育成ウマ娘は2024/1/1から2026/1/31までに開催されたガチャでリリースされた…が出現します」
  const re = lane === "train" ? /★3育成ウマ娘は[^。\n]*が出現します/g : /SSRサポートカードは[^。\n]*が出現します/g;
  for (const [x] of t.matchAll(re)) {
    const range = x.match(/(\d{4}\/\d+\/\d+)から(\d{4}\/\d+\/\d+)までに開催/);
    const until = x.match(/(\d{4}\/\d+\/\d+)(?: \d+:\d+)?までに開催/);
    if (!range && !until) continue;
    const type = x.match(/(スピード|スタミナ|パワー|根性|賢さ)タイプ/);
    const parts = [range ? `${krYmd(range[1])}~${krYmd(range[2])} 출시` : `${krYmd(until![1])}까지 출시`];
    if (type) parts.push(`${TYPE[type[1]][1]} 타입`);
    if (x.includes("夏に関連した衣装")) { parts.push("여름 의상"); listable = false; }
    if (x.includes("クリスマスに関連した衣装")) { parts.push("크리스마스 의상"); listable = false; }
    push(parts.join(" · "), { label: null, from: range ? ymd(range[1]) : null, to: ymd(range ? range[2] : until![1]), types: type ? [TYPE[type[1]][0]] : null });
  }
  // 2) 「2022/8/19までに登場した育成ウマ娘が対象です」「…までに開催されたガチャでリリースされたサポートカードが対象です」
  const target = lane === "train" ? "育成ウマ娘" : "サポートカード";
  for (const m of t.matchAll(new RegExp(`(\\d{4}/\\d+/\\d+)(?: \\d+:\\d+)?までに(?:登場した|開催されたガチャでリリースされた)${target}が対象`, "g"))) {
    push(`${krYmd(m[1])}까지 출시`, { label: null, from: null, to: ymd(m[1]), types: null });
  }
  // 3) 카드를 직접 적은 목록: ■登場する育成ウマ娘 / ■対象ウマ娘 / ■第1R対象サポートカード …
  if (!rules.length) {
    const head = lane === "train" ? /■(?:登場する育成ウマ娘|対象(?:育成)?ウマ娘)\n/g : /■(?:登場するサポートカード|(第\d+R)?対象サポートカード)\n/g;
    for (const m of t.matchAll(head)) {
      const cards: string[] = [];
      const chars: string[] = [];
      for (const l of t.slice((m.index ?? 0) + m[0].length).split("\n")) {
        const raw = l.trim();
        if (!raw || raw.startsWith("※")) break;
        const top = lane === "train" ? /^★★★\s*/ : /^SSR\s*/;
        const low = lane === "train" ? /^★★?\s+\[/ : /^S?R\s+\[/;
        if (low.test(raw) && !top.test(raw)) continue;
        const x = raw.replace(top, "").replace(/^★+\s*/, "");
        if (/^\[.+\].+$/.test(x)) cards.push(x);
        else if (/^[^\s[\]■]{2,20}$/.test(x) && lane === "train") chars.push(x);
        else break;
      }
      const label = m[1] ? toKo(m[1]).trim() : null;
      if (cards.length) push(`${label ? `${label} ` : ""}지정 ${cards.length}${unit}`, { label, ids: cards.map((n) => idOf(tb, lane, n)).filter((id): id is number => id !== null) });
      else if (chars.length)
        push(`지정 캐릭터 ${chars.length}명 (다른 의상 포함)`, { label: null, to: startJp - 1, chars: chars.map((n) => tb.charIds.get(z2h(n))).filter((id): id is number => !!id) });
    }
  }
  // 4) 애니·극장판 등장 캐릭터 "일부" (목록 비공개)
  if (!rules.length && new RegExp(`登場したキャラの${target}の一部が対象`).test(t)) {
    texts.push(t.includes("劇場版") ? "극장판 등장 캐릭터 일부 (목록은 게임 안에서만 공개)" : "TV 애니메이션 등장 캐릭터 일부 (목록은 게임 안에서만 공개)");
    listable = false;
  }
  return { scope: texts.length ? texts.join(" / ") : null, rules: listable && rules.length ? rules : null };
}

type StepLane = Pick<StepUp, "laps" | "steps" | "excluded"> & { topCutoffJp: number | null; lowCutoffJp: number | null };

function stepUpLane(text: string, lane: Lane, tb: CardTables): StepLane {
  const label = lane === "train" ? "★3セレクトステップアップガチャ" : "SSRセレクトステップアップガチャ";
  const other = lane === "train" ? "SSRセレクトステップアップガチャ" : "★3セレクトステップアップガチャ";
  const t = z2h(text);
  // 바퀴 수: 「…は(お一人様)N周限定」, 추가 공지(N周限定→M周限定)가 있으면 큰 값
  let laps = 0;
  for (const m of t.matchAll(new RegExp(`${label}」?(?:は)?(?:お一人様)?\\s*(\\d)周限定(?:→(\\d)周限定)?`, "g"))) laps = Math.max(laps, Number(m[1]), Number(m[2] ?? 0));
  if (!laps) for (const m of t.matchAll(/(\d)周限定/g)) laps = Math.max(laps, Number(m[1]));
  if (!laps) laps = 1;
  // 단계표: 「ステップの内容」 뒤에서 이 레인 표만. 두 레인을 한 공지에 적은 경우에만 표 앞에 레인 이름이 붙는다
  const body = t.slice(t.indexOf("ステップの内容"));
  const at = body.indexOf(label);
  const firstStep = body.search(/STEP1\s*[\d,]+\s*個/);
  const own = at >= 0 && at < body.lastIndexOf("STEP5") && (at < firstStep || body.indexOf(other) >= 0) ? body.slice(at) : body;
  const steps: { cost: number; bonus: StepBonus }[] = [];
  for (const m of own.matchAll(/STEP(\d)\s*([\d,]+)\s*個([\s\S]*?)(?=STEP\d\s*[\d,]+\s*個|育成ウマ娘\s|サポートカード\s\d|$)/g)) {
    if (steps.length === 5) break;
    steps.push({ cost: Number(m[2].replace(/,/g, "")), bonus: /選択/.test(m[3]) ? "pick" : /以上/.test(m[3]) ? "mid" : "top" });
  }
  const topLabel = lane === "train" ? "★3育成ウマ娘を対象" : "SSRサポートカードを対象";
  const top = t.match(new RegExp(`(\\d{4}/\\d+/\\d+)(?: \\d+:\\d+)?までに開催されたガチャでリリースされた${topLabel}`));
  const low = t.match(lane === "train" ? /★1育成ウマ娘と★2育成ウマ娘は(\d{4}\/\d+\/\d+)/ : /RサポートカードとSRサポートカードは(\d{4}\/\d+\/\d+)/);
  const excluded: StepUp["excluded"] = [];
  const ex = lane === "train" ? t.match(/対象外の育成ウマ娘\n([\s\S]*?)\n\s*\n/) : null;
  if (ex) {
    for (const line of ex[1].split("\n")) {
      const m = line.trim().match(/^\[(.+)\](.+)$/);
      if (m) excluded.push({ id: idOf(tb, lane, `[${m[1]}]${m[2]}`), name: `[${m[1]}]${m[2]}` });
    }
  }
  return { laps, steps, topCutoffJp: top ? ymd(top[1]) : null, lowCutoffJp: low ? ymd(low[1]) : null, excluded };
}

export type UmapyoiGacha = { id: number; type: number; card_type: string; start_date: number; end_date: number; image_url: string | null };
export type KrSpecial = { id: number; start: number; end: number };
export type GachaGroup = { announce: number; gachas: UmapyoiGacha[] };

/** umapyoi 가챠 목록에서 확정 가챠(type 5)·셀렉트 스텝업(type 14)을 같은 공지끼리 묶는다 */
export function gachaGroups(list: UmapyoiGacha[]): GachaGroup[] {
  const groups = new Map<string, UmapyoiGacha[]>();
  for (const g of list) {
    if (g.type !== 5 && g.type !== 14) continue;
    const k = `${g.type}|${g.start_date}|${g.end_date}`;
    groups.set(k, [...(groups.get(k) ?? []), g]);
  }
  // 이미지 없는 단계·변형 가챠는 같은 종류·기간의 이미지로 공지를 찾는다
  return [...groups.values()].flatMap((gachas) => {
    const img = gachas.find((g) => g.image_url)?.image_url;
    const m = img?.match(/announce\/(\d+)/);
    return m ? [{ announce: Number(m[1]), gachas }] : [];
  });
}

/** 확정 가챠의 한국 날짜: gametora 한국 특수 가챠에 같은 ID가 있으면 그 날짜, 없으면 일본 날짜 + 476일 */
export function krDates(firstId: number, members: number[], startJp: number, endJp: number | null, kr: Map<number, KrSpecial>) {
  const krb = [firstId, ...members].map((id) => kr.get(id)).find(Boolean);
  if (!krb) return { startKr: startJp + GAP, endKr: endJp !== null ? endJp + GAP : null, krConfirmed: false };
  const endKr = krb.end < 2_000_000_000 && krb.end - krb.start < 10 * 365 * DAY ? dayOfTs(krb.end) : null;
  return { startKr: Math.max(dayOfTs(krb.start), KR_LAUNCH), endKr, krConfirmed: true };
}

/** 묶인 가챠와 그 공지로 확정 가챠 상품·셀렉트 스텝업을 만든다. 표를 못 읽은 스텝업은 warn으로 알리고 뺀다 */
export function buildGachaItems(groups: GachaGroup[], notices: Map<number, Notice>, kr: Map<number, KrSpecial>, tb: CardTables, warn: (msg: string) => void = () => {}) {
  const confirmed: ShopItem[] = [];
  const stepUps: StepUp[] = [];
  for (const { announce, gachas } of groups) {
    const notice = notices.get(announce);
    if (!notice?.title) continue;
    const g0 = gachas[0];
    for (const lane of ["train", "support"] as const) {
      const members = gachas.filter((g) => (g.card_type === "Support Card" ? "support" : "train") === lane);
      if (!members.length) continue;
      if (g0.type === 5) {
        const t = z2h(notice.text);
        const paidJewels = Number(t.match(/有償ジュエル([\d,]+)個/)?.[1]?.replace(/,/g, "") ?? 0) || null;
        const limit = Number(t.match(/お一人様(\d+)回限/)?.[1] ?? 0) || null;
        const startJp = dayOfTs(g0.start_date);
        // 끝이 없는(상설) 가챠는 2038년 값이 들어 있다
        const endJp = g0.end_date > 2_000_000_000 ? null : dayOfTs(g0.end_date);
        confirmed.push({
          id: `confirmed-${lane}-${members[0].id}`,
          lane,
          kind: "random",
          paid: true,
          name: confirmedName(notice.title, lane),
          nameJp: notice.title.replace(/開催！?$/, ""),
          how: [paidJewels ? `유료 쥬얼 ${paidJewels.toLocaleString("en-US")}개 10연` : null, limit ? `1인 ${limit}회` : null, members.length > 1 ? `${members.length}종` : null].filter(Boolean).join(" · "),
          startJp,
          endJp,
          ...krDates(members[0].id, members.map((m) => m.id), startJp, endJp, kr),
          count: 1,
          ...confirmedScope(notice.text, lane, startJp, tb),
          url: noticeUrl(announce),
          sourceLabel: "일본 공식 공지",
        });
      } else {
        const part = stepUpLane(notice.text, lane, tb);
        if (part.steps.length !== 5 || part.lowCutoffJp === null || part.topCutoffJp === null) {
          warn(`스텝업 표를 못 읽음: 공지 ${announce} ${lane}`);
          continue;
        }
        // 시작일 = ★1·★2(R·SR) 범위 기준일(시작일 11:59). 재개최로 umapyoi 날짜가 바뀐 배너도 처음 개최일로 맞춘다
        const startJp = part.lowCutoffJp;
        const period = z2h(notice.text).match(/開催期間\s*\d+\/\d+\s*\d+:\d+\s*~\s*(\d+)\/(\d+)\s*(\d+):(\d+)/);
        const sd = new Date(startJp * DAY * 1000);
        const endJp = period ? dayOfYmd(Number(period[1]) < sd.getUTCMonth() + 1 ? sd.getUTCFullYear() + 1 : sd.getUTCFullYear(), Number(period[1]), Number(period[2])) : dayOfTs(g0.end_date);
        stepUps.push({
          id: members[0].id,
          lane,
          name: lane === "train" ? "★3 셀렉트 스텝업 가챠" : "SSR 셀렉트 스텝업 가챠",
          nameJp: notice.title.replace(/開催！?$/, ""),
          startJp,
          endJp,
          startKr: startJp + GAP,
          endKr: endJp + GAP,
          art: members.find((m) => m.image_url)?.image_url ?? gachas.find((g) => g.image_url)?.image_url ?? null,
          laps: part.laps,
          steps: part.steps,
          topCutoffJp: part.topCutoffJp,
          lowCutoffJp: part.lowCutoffJp,
          excluded: part.excluded,
          url: noticeUrl(announce),
        });
      }
    }
  }
  return { confirmed, stepUps };
}

/** 상품 출처 주소의 공지 번호 (스냅샷이 이미 읽은 공지를 다시 읽지 않으려고) */
export const announceOfUrl = (url: string): number | null => {
  const m = url.match(/umamusume\.jp\/news\/detail\?id=(\d+)/);
  return m ? Number(m[1]) : null;
};

/** 유료 선택권 패키지에 판매 기간이 없을 때 볼 판매 일수 (흑우팩과 같은 값) */
const SELECT_PACK_DEFAULT_DAYS = 30;

/**
 * 유료 선택권 패키지(예: "3만원 패키지 (쥬얼 1,500개 포함, 1회 구매)")를 사료계산기의 흑우팩 판매로 바꾼다.
 * 패키지에 든 유료 쥬얼만 계산에 넣는다. 쥬얼을 쓰기만 하는 랜덤뽑기권은 넣지 않는다
 */
export function selectPackSales(items: readonly ShopItem[]): JewelPackSale[] {
  return items.flatMap((i) => {
    if (!i.paid || i.kind !== "select") return [];
    const jewels = i.how.match(/쥬얼 ([\d,]+)개 포함/);
    const won = i.how.match(/(\d+)만원 패키지/);
    if (!jewels || !won) return [];
    const ticket = i.lane === "train" ? "★3 선택권" : "SSR 선택권";
    return [
      {
        id: i.id,
        sale: i.name.replace(/\s*(★3|SSR) 선택권$/, ""),
        startJp: i.startJp,
        startKr: i.startKr,
        endKr: i.endKr ?? i.startKr + SELECT_PACK_DEFAULT_DAYS - 1,
        jewels: Number(jewels[1].replace(/,/g, "")),
        count: i.count,
        url: i.url,
        title: `${ticket} ${won[1]}만원 패키지`,
        priceKrw: Number(won[1]) * 10_000,
      },
    ];
  });
}
