// 선택권: 주년 선택권 범위, 시트의 유료 선택권 패키지
import type { ShopItem } from "../shop.ts";
import type { ScopeRule } from "../shopScope.ts";
import type { Lane } from "../gametora.ts";
import { kstDate } from "../dates.ts";
import { type CardTables, csvRows, GAP, idOf, krYmd, type Notice, noticeUrl, PACKAGE_GID, SHEET, sheetDay, ymd, z2h } from "./common.ts";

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
    const year = n.postAt ? kstDate(n.postAt).getUTCFullYear() : null;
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

export function selectScope(defs: Record<string, SelectScopeDef>, t: CardTables | null, anniv: string, lane: Lane): SelectExtra {
  const x = defs[`${anniv}|${lane}`];
  if (!x) return { scope: null, rules: null, url: null, sale: null };
  const top = lane === "train" ? "★3" : "SSR";
  const exclude = t ? (x.exclude ?? []).map((n) => idOf(t, lane, n)).filter((id): id is number => id !== null) : [];
  const scope = `${krYmd(x.to)}까지 가챠로 출시된 ${top}${x.exclude ? ` (${x.exclude.length}종 제외)` : ""}`;
  // 4:59에 끝나서 실제 마지막 판매일은 그 전날이다
  const sale = x.sale ? { startJp: ymd(x.sale[0]), endJp: ymd(x.sale[1]) - 1 } : null;
  return { scope, rules: [{ label: null, from: null, to: ymd(x.to), exclude, note: null }], url: noticeUrl(x.notice), sale };
}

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

