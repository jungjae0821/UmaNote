import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { noonTimestamp, todayKr } from "@/lib/dates";
import { getBanners, getCards, getPredictedReleases, type Card } from "@/lib/gametora";
import { krRelease, releaseState } from "@/lib/release";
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
  const [cards, compare, starts, predicted] = await Promise.all([
    getCards(),
    getCompareCards(),
    getScenarioStartsKr(),
    getPredictedReleases(),
  ]);
  // gametora의 release_ko는 출시 뒤 늦게 채워지므로 도감과 같이 픽업 일정으로도 출시를 판단한다.
  // 픽업이 아닌 R·SR(배너에 같이 풀리는 카드)과 이벤트 보상 카드는 픽업 일정에 없어서 한국 출시 예상일 정오로 본다
  const banners = await getBanners(cards);
  const now = Math.floor(Date.now() / 1000);
  const isReleased = (card: Card) => {
    const kr = krRelease(card, banners);
    if (kr.day !== null) return releaseState(kr, now) !== "upcoming";
    const day = predicted.get(`support:${card.id}`);
    return day !== undefined && noonTimestamp(day) <= now;
  };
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
        released: isReleased(card),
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
