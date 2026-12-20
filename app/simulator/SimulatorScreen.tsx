import Link from "next/link";
import { BgmMuteButton } from "@/components/BgmMuteButton";
import { isSimulatable, pickupLabel, toViewBanner } from "@/lib/bannerView";
import { todayKr, showEstimate } from "@/lib/dates";
import { buildPool } from "@/lib/gachaPool";
import { cardIndex, getBannerLineup, getBanners, getCards, type Lane } from "@/lib/gametora";
import { BannerSelect } from "./BannerSelect";
import { Simulator } from "./Simulator";
import "./simulator.css";

const TABS: { value: Lane | "stepup"; label: string }[] = [
  { value: "train", label: "육성 우마무스메" },
  { value: "support", label: "서포트 카드" },
  { value: "stepup", label: "셀렉트 스텝업" },
];

/** 페이지 제목과 가챠 종류 탭. 스텝업 화면도 같이 쓴다 */
export function SimulatorHead({ current }: { current: Lane | "stepup" }) {
  return (
    <>
      <div className="page-head with-tag">
        <h1>가챠 시뮬레이터</h1>
        <BgmMuteButton />
      </div>
      <nav className="seg sim-tabs" aria-label="가챠 종류">
        {TABS.map((t) => (
          <Link key={t.value} href={`/simulator?lane=${t.value}`} aria-current={t.value === current ? "page" : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

/**
 * bannerId가 없거나 맞는 배너가 없으면 진행 중인 배너를 고른다.
 * 픽업은 시작일 12:00에 바뀌므로 날짜가 아니라 시각으로 판정한다 (페이지는 0시·6시·12시·18시에 다시 그려진다)
 */
export async function SimulatorScreen({ lane, bannerId }: { lane: Lane; bannerId: number | null }) {
  const today = todayKr();
  const now = Math.floor(Date.now() / 1000);
  const cards = await getCards();
  const idx = cardIndex(cards);
  const banners = (await getBanners(cards, { jpProjection: true })).filter((b) => b.lane === lane && isSimulatable(b));
  const newest = banners.slice().reverse();
  const selected =
    newest.find((b) => b.id === bannerId) ??
    newest.find((b) => b.startTs <= now && now <= b.endTs) ??
    newest.find((b) => b.startTs <= now) ??
    newest[0];
  const lineup = selected ? await getBannerLineup(selected) : {};

  return (
    <>
      <SimulatorHead current={lane} />
      {!selected ? (
        <p className="panel glass empty">gametora.com에서 배너 정보를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.</p>
      ) : (
        <>
          <Simulator
            key={`${lane}-${selected.id}`}
            lane={lane}
            banner={toViewBanner(selected)}
            pool={buildPool(selected, lineup, idx.get)}
            today={today}
            switcher={
              <BannerSelect
                key="switcher"
                lane={lane}
                selected={selected.id}
                options={newest.map((b) => {
                  const v = toViewBanner(b);
                  const tags = [v.selectPickup && "셀렉트", v.paidOnly && "유료 전용", showEstimate(b.estimated, b.start) && "날짜 예상"].filter((t): t is string => !!t);
                  return {
                    id: b.id,
                    title: pickupLabel(v),
                    start: b.start,
                    end: b.end,
                    endUndecided: v.endUndecided,
                    art: v.art,
                    faces: v.pickups.map((p) => p.art),
                    tags,
                    state: now < b.startTs ? "future" : now > b.endTs ? "ended" : "live",
                    search: [pickupLabel(v, 99), ...v.pickups.map((p) => p.title), ...v.pickupNames.map((p) => p.title)].join(" "),
                  };
                })}
              />
            }
          />
        </>
      )}
    </>
  );
}
