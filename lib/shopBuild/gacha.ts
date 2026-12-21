// 확정 가챠 · 셀렉트 스텝업
import type { ShopItem, StepUp } from "../shop.ts";
import type { ScopeRule } from "../shopScope.ts";
import type { Lane, SupportType } from "../gametora.ts";
import type { StepBonus } from "../stepUp.ts";
import { DAY_SEC } from "../dates.ts";
import { type CardTables, confirmedName, dayOfTs, dayOfYmd, GAP, idOf, KR_LAUNCH, krYmd, type Notice, noticeUrl, toKo, ymd, z2h } from "./common.ts";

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
  const endKr = krb.end < 2_000_000_000 && krb.end - krb.start < 10 * 365 * DAY_SEC ? dayOfTs(krb.end) : null;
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
        const sd = new Date(startJp * DAY_SEC * 1000);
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

