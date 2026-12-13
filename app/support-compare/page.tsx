import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { todayKr } from "@/lib/dates";
import { getCards } from "@/lib/gametora";
import {
  getCompareCards,
  getScenarioStartsKr,
} from "@/lib/supportCompare.server";
import { TRAINING_SCENARIOS } from "@/lib/trainingValues";
import {
  SupportCompare,
  type CompareRow,
  type ScenarioOption,
} from "./SupportCompare";
import "./support-compare.css";

export const metadata: Metadata = pageMeta(
  "서포트 비교",
  "우마무스메 서포트 카드를 최대 6장까지 골라 돌파 단계별로 비교합니다. 시나리오별 우정 트레이닝 상승량을 계산합니다.",
  "/support-compare",
);
export const revalidate = 21600;

export default async function SupportComparePage() {
  const today = todayKr();
  const [cards, compare, starts] = await Promise.all([
    getCards(),
    getCompareCards(),
    getScenarioStartsKr(),
  ]);
  const info = new Map(
    cards.filter((c) => c.lane === "support").map((c) => [c.id, c]),
  );

  const rows: CompareRow[] = compare.flatMap((c) => {
    const card = info.get(c.id);
    if (!card) return [];
    return [
      {
        ...c,
        name: card.name,
        title: card.title,
        art: card.art,
        released: card.releaseKr !== null && card.releaseKr <= today,
      },
    ];
  });

  const scenarios: ScenarioOption[] = TRAINING_SCENARIOS.map((s) => ({
    key: s.key,
    name: s.name,
    released:
      starts[s.scenarioId] !== undefined && starts[s.scenarioId] <= today,
    values: s.values,
  }));
  // 처음 고르는 시나리오: 한국서버에 가장 최근에 나온 것
  const latest = [...TRAINING_SCENARIOS]
    .filter(
      (s) =>
        starts[s.scenarioId] !== undefined && starts[s.scenarioId] <= today,
    )
    .sort((a, b) => starts[b.scenarioId] - starts[a.scenarioId])[0];

  return (
    <>
      <div className="page-head">
        <h1>서포트 비교</h1>
      </div>
      {rows.length === 0 ? (
        <p className="panel glass empty">
          gametora.com에서 서포트 카드 자료를 불러오지 못했습니다. 잠시 뒤
          새로고침해 주세요.
        </p>
      ) : (
        <SupportCompare
          rows={rows}
          scenarios={scenarios}
          defaultScenario={latest?.key ?? scenarios[0].key}
        />
      )}
    </>
  );
}
