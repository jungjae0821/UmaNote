// 흑우팩(회수 한정 쥬얼팩)과 유료 선택권 패키지의 판매
import type { ShopItem } from "../shop.ts";
import { jewelPackPrice, type JewelPackSale } from "../calcOptions.ts";
import { kstDate } from "../dates.ts";
import { csvRows, dayOfYmd, GAP, type Notice, noticeUrl, PACKAGE_GID, SHEET, sheetDay, z2h } from "./common.ts";

// ---------- 흑우팩 ----------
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
    const year = kstDate(n.postAt).getUTCFullYear();
    const t = z2h(n.text);
    for (const m of t.matchAll(/([^・\n]*?)\s*(\d+)回限定\s*ジュエル\s*(\d+)個(?!\s*\((?:有償|WebStore))/g)) {
      const rest = t.slice(m.index! + m[0].length, m.index! + m[0].length + 400);
      const p = rest.match(/販売期間\s*(?:(\d{4})\/)?(\d+)\/(\d+)\s*12:00\s*~\s*(?:(\d{4})\/)?(\d+)\/(\d+)\s*4:59/);
      if (!p) continue;
      const [sy, sm, sd, ey, em, ed] = [p[1], p[2], p[3], p[4], p[5], p[6]].map((x) => (x ? Number(x) : null));
      const y1 = sy ?? (sm! > kstDate(n.postAt).getUTCMonth() + 3 ? year - 1 : year);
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

