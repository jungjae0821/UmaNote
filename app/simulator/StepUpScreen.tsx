import { noonTimestamp, todayKr, showEstimate } from "@/lib/dates";
import type { PoolCard } from "@/lib/gachaPool";
import { getCards, type Card } from "@/lib/gametora";
import { getShopData } from "@/lib/shop.server";
import { BannerSelect } from "./BannerSelect";
import { SimulatorHead } from "./SimulatorScreen";
import { StepUpSimulator } from "./StepUpSimulator";
import "./simulator.css";

const toPool = (c: Card): PoolCard => ({ id: c.id, name: c.name, title: c.title, rarity: c.rarity, weight: 0, pickup: false, art: c.art, supportType: c.supportType });
const laneName = (lane: string) => (lane === "train" ? "★3" : "SSR");

/**
 * bannerId가 없으면 진행 중 → 가장 가까운 예정 → 가장 최근 스텝업 순으로 고른다.
 * 미래시와 같이 시작일 12:00에 열리고 종료일 11:59에 닫히는 것으로 보고 시각으로 판정한다
 */
export async function StepUpScreen({ bannerId }: { bannerId: number | null }) {
  const today = todayKr();
  const now = Math.floor(Date.now() / 1000);
  const opens = (s: { startKr: number }) => noonTimestamp(s.startKr);
  const closes = (s: { endKr: number }) => noonTimestamp(s.endKr) - 60;
  const newest = (await getShopData()).stepUps.slice().sort((a, b) => b.startKr - a.startKr || a.lane.localeCompare(b.lane));
  const selected =
    newest.find((s) => s.id === bannerId) ??
    newest.find((s) => opens(s) <= now && now <= closes(s)) ??
    newest.filter((s) => opens(s) > now).at(-1) ??
    newest[0];

  const all = selected ? (await getCards()).filter((c) => c.lane === selected.lane) : [];
  const cards = all.filter((c) => c.obtained === "gacha" && c.releaseJp !== null);
  const excluded = new Set(selected?.excluded.map((e) => e.id) ?? []);
  // 고를 수 있는 ★3·SSR: 기준일까지 가챠로 출시된 카드 (공지의 제외 카드 빼고), 최신 순
  const candidates = selected
    ? cards
        .filter((c) => c.rarity === 3 && (c.releaseJp as number) <= selected.topCutoffJp && !excluded.has(c.id))
        .sort((a, b) => (b.releaseJp as number) - (a.releaseJp as number) || b.id - a.id)
        .map(toPool)
    : [];
  // ★1·★2(R·SR): 스텝업 시작(12:00) 전에 열린 가챠로 출시된 카드
  const lowPool = (rarity: number) => (selected ? cards.filter((c) => c.rarity === rarity && (c.releaseJp as number) < selected.lowCutoffJp).map(toPool) : []);

  return (
    <>
      <SimulatorHead current="stepup" />
      {!selected ? (
        <p className="panel glass empty">셀렉트 스텝업 가챠 자료가 없습니다.</p>
      ) : (
        <>
          <StepUpSimulator
            key={selected.id}
            banner={{ id: selected.id, lane: selected.lane, name: selected.name, startKr: selected.startKr, endKr: selected.endKr, startJp: selected.startJp, art: selected.art, laps: selected.laps, steps: selected.steps, url: selected.url, topCutoffJp: selected.topCutoffJp }}
            candidates={candidates}
            mid={lowPool(2)}
            low={lowPool(1)}
            excluded={selected.excluded.map((e) => {
              const c = all.find((x) => x.id === e.id);
              return c ? `${c.name}(${c.title})` : e.name;
            })}
            today={today}
            topName={laneName(selected.lane)}
            switcher={
              <BannerSelect
                key="switcher"
                lane="stepup"
                selected={selected.id}
                options={newest.map((s) => ({
                  id: s.id,
                  title: s.name,
                  start: s.startKr,
                  end: s.endKr,
                  endUndecided: false,
                  art: s.art,
                  faces: [],
                  tags: [s.lane === "train" ? "육성" : "서포트", ...(showEstimate(true, s.startKr) ? ["날짜 예상"] : [])],
                  state: now < opens(s) ? "future" : now > closes(s) ? "ended" : "live",
                  search: s.name,
                }))}
              />
            }
          />
        </>
      )}
    </>
  );
}
