// 픽업 무료 뽑기(주년·설날 등의 "매일 무료 10연", 일부 픽업의 "매일 무료 1회").
// uma.guide 뽑기 플래너가 일본 클라이언트 마스터 DB(gacha_free_campaign)에서 뽑아 배너마다 붙여 둔 값을 읽는다.
// 한국서버도 같은 배너에 같은 횟수로 열린다 (2.5주년 2024-12-12 최대 100회, 4주년 2026-06-15 최대 120회로 확인).
import { DAY_SEC, KST_OFFSET_SEC } from "./dates.ts";

/** freePullType = 하루에 무료로 뽑는 횟수 (1 또는 10). 날짜는 일본서버 타임스탬프(초) */
export type FreePullCampaign = { freePullType: number; freePullStartDate: number; freePullEndDate: number };

/** gametora 배너 ID → 그 픽업에서 무료로 뽑을 수 있는 총 횟수 */
export type FreePullTable = Record<number, number>;

// 무료 뽑기는 일본 시각 05:00에 하루가 바뀐다
const gachaDay = (ts: number) => Math.floor((ts + KST_OFFSET_SEC - 5 * 3600) / DAY_SEC);

/**
 * 캠페인마다 무료로 뽑는 날 수 × 하루 횟수를 더한다 (uma.guide 계산과 같다).
 * 하루 10연 캠페인이 다른 배너로 이어질 때, 바뀌는 날은 앞 캠페인에서 이미 세었으므로 다시 세지 않는다.
 */
export function freePullTotals(campaigns: Map<number, FreePullCampaign[]>): Map<number, number> {
  const tenEnds = new Set([...campaigns.values()].flat().filter((c) => c.freePullType === 10).map((c) => c.freePullEndDate));
  const days = (c: FreePullCampaign) => {
    const prevEnd = c.freePullStartDate - 1;
    const continued = c.freePullType === 10 && tenEnds.has(prevEnd) && gachaDay(prevEnd) === gachaDay(c.freePullStartDate);
    return Math.max(0, gachaDay(c.freePullEndDate) - gachaDay(c.freePullStartDate) + (continued ? 0 : 1));
  };
  const totals = new Map<number, number>();
  for (const [id, list] of campaigns) {
    const total = list.reduce((a, c) => a + c.freePullType * days(c), 0);
    if (total > 0) totals.set(id, total);
  }
  return totals;
}

const isCampaign = (v: unknown): v is FreePullCampaign =>
  typeof v === "object" && v !== null && ["freePullType", "freePullStartDate", "freePullEndDate"].every((k) => Number.isFinite((v as Record<string, unknown>)[k]));

/**
 * uma.guide 데이터 모듈에서 배너별 무료 뽑기를 읽어 gametora 배너 ID로 바꾼다.
 * - 배너 목록: {"id":30187,"jpStartDate":…,"freePulls":[{…}]} 꼴. "30187_JP"처럼 _JP가 붙은 항목은 일본서버 ID 그대로다.
 * - 2023-08 이후 uma.guide ID는 gametora ID와 어긋나서, 모듈 안의 대응표 {30186:"30188",…}로 바꾼다 (_JP 항목은 제외).
 */
export function plannerFreePulls(source: string): FreePullTable {
  const map = new Map<number, number>();
  const mapLiteral = source.match(/\{30\d{3}:"30\d{3}"(?:,\d+:"\d+")*\}/)?.[0];
  if (mapLiteral) for (const [, from, to] of mapLiteral.matchAll(/(\d+):"(\d+)"/g)) map.set(Number(from), Number(to));

  const campaigns = new Map<number, FreePullCampaign[]>();
  const entry = /\{"id":"?(\d+)(_JP)?"?,"jpStartDate":\d+,"jpEndDate":\d+[^{}[\]]*?"freePulls":(\[(?:\{[^{}]*\},?)*\])/g;
  let banners = 0;
  for (const [, rawId, jpOnly, list] of source.matchAll(entry)) {
    banners++;
    const parsed: unknown = JSON.parse(list);
    if (!Array.isArray(parsed) || parsed.length === 0) continue;
    const id = Number(rawId);
    const gametoraId = !jpOnly && map.has(id) ? map.get(id)! : id;
    const known = campaigns.get(gametoraId) ?? [];
    const seen = new Set(known.map((c) => JSON.stringify(c)));
    // 같은 배너 안에 똑같은 캠페인이 두 번 적혀 있어도 한 번만 센다
    const fresh = parsed.filter(isCampaign).filter((c) => {
      const key = JSON.stringify(c);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    campaigns.set(gametoraId, [...known, ...fresh]);
  }
  if (banners === 0) throw Error("Planner free pull banners missing");
  return Object.fromEntries(freePullTotals(campaigns));
}
