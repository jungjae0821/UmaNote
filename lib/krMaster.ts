// 한국판 클라이언트 master.mdb에서 뽑은 보상·셀렉트 픽업 일정 (scripts/extract-kr-master.mjs가 만든 lib/data/krMaster.json).
// DB가 한국 일정을 담고 있는 날(coversUntilKr)까지는 이 값이 사용자 보상 시트와 일본 날짜 + 476일 추정보다 우선한다.
import data from "./data/krMaster.json" with { type: "json" };
import { isG1Mission } from "./g1Campaign.ts";
import { fixKo } from "./koName.ts";
import type { Income, IncomeSource } from "./jewelPlan.ts";
import type { Rewards } from "./rewards.ts";

export type KrMasterRow = Rewards & {
  id: string;
  source: string;
  name: string;
  startKr: number;
  endKr: number;
  condition?: string;
  loginDay?: number;
};

export type KrMasterData = { coversUntilKr: number; rows: KrMasterRow[] };

export type KrSelectPickup = { id: number; lane: "train" | "support"; name: string; startTs: number; endTs: number };

export const KR_MASTER = data as unknown as KrMasterData & { checkedAt: string; selectPickups: KrSelectPickup[] };

const incomeSource = (source: string): IncomeSource => (source === "story" ? "story" : source === "login" ? "login" : "limited");

/** DB 행을 사료계산기 보상 행으로 바꾼다. 분류(category)는 DB 추출의 종류 이름을 그대로 쓴다 */
export function krMasterIncomes(rows: readonly KrMasterRow[]): Income[] {
  return rows.map((r) => ({
    ...r,
    name: fixKo(r.name),
    source: incomeSource(r.source),
    category: r.source,
    condition: r.condition ?? (r.source === "login" ? "기간 중 매일 로그인" : "이벤트 보상 및 교환소 재고 전부 획득"),
    reference: "한국판 클라이언트 master.mdb",
  }));
}

/** DB에 없는 보상: 운영 선물, 캐릭터 스토리, 시나리오 평가점 보상 */
function outsideMaster(i: Income): boolean {
  if (i.source === "gift") return true;
  const category = i.category ?? i.source;
  return category === "character-story" || category === "scenario-score" || /평가점|評価点/.test(i.name);
}

/**
 * DB가 다루는 날(coversUntilKr)까지의 보상을 DB 값으로 바꾼다.
 * - DB에 없는 종류(운영 선물 등)는 그대로 둔다.
 * - GⅠ 기념 미션은 한국 DB가 다음 해에 같은 미션을 다시 쓰려고 날짜를 비워 두기도 해서, DB에 같은 날 GⅠ 미션이 있을 때만 바꾼다.
 * - 그 뒤 날짜는 건드리지 않는다.
 */
export function applyKrMaster(incomes: readonly Income[], master: KrMasterData = KR_MASTER): Income[] {
  const db = krMasterIncomes(master.rows.filter((r) => r.startKr <= master.coversUntilKr));
  const g1Days = new Set(db.filter(isG1Mission).map((r) => r.startKr));
  const kept = incomes.filter((i) => {
    if (i.startKr > master.coversUntilKr || outsideMaster(i)) return true;
    if (isG1Mission(i) || i.category === "g1") return ![-1, 0, 1].some((d) => g1Days.has(i.startKr + d));
    return false;
  });
  const ids = new Set(kept.map((i) => i.id));
  return [...kept, ...db.filter((r) => !ids.has(r.id))].sort((a, b) => a.startKr - b.startKr || a.id.localeCompare(b.id));
}
