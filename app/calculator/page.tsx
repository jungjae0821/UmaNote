import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { toViewBanner } from "@/lib/bannerView";
import { SERVER_GAP_DAYS, todayKr } from "@/lib/dates";
import { getFreePulls } from "@/lib/freePulls.server";
import { getBanners, getCards, getEvents } from "@/lib/gametora";
import { competitionSchedule, getJewelIncomes } from "@/lib/jewelIncome";
import { jewelPackEndsAt } from "@/lib/jewelPlan";
import { getJewelPacks, getShopData } from "@/lib/shop.server";
import { selectPackSales } from "@/lib/shopBuild";
import { Calculator } from "./Calculator";
import "./calculator.css";

export const metadata: Metadata = pageMeta("사료계산기", "우마무스메 한국서버 목표 픽업까지 모일 쥬얼과 뽑기 횟수를 계산합니다. 데일리·이벤트·서클 보상까지 반영합니다.", "/calculator");
// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

export default async function CalculatorPage() {
  const today = todayKr();
  const now = Math.floor(Date.now() / 1000);
  // 목표로 고를 수 있는 범위: 아직 끝나지 않은 픽업부터 지금 일본서버에서 진행 중인 픽업까지 (한국 예상일 = 일본 날짜 + 476일)
  const until = today + SERVER_GAP_DAYS;
  const cards = await getCards();
  const [banners, events, incomes, freePulls, jewelPacks, shop] = await Promise.all([getBanners(cards, { jpProjection: true }), getEvents(cards), getJewelIncomes(), getFreePulls(), getJewelPacks(), getShopData()]);
  // 흑우팩과 쥬얼이 든 유료 선택권 패키지를 한 목록으로, 판매 시작 순서대로
  const packs = [...jewelPacks, ...selectPackSales(shop.items)].sort((a, b) => a.startKr - b.startKr || a.id.localeCompare(b.id));
  const targets = banners
    .filter((b) => !b.paidOnly && b.end >= today && b.start <= until && (b.pickups.length > 0 || b.pickupNames.length > 0 || b.selectPickup))
    .map((b) => toViewBanner(b, freePulls[b.id] ?? 0));

  // 보상·대회는 오늘 날짜 것도 넘긴다. 자정~05:00에는 게임 날짜가 아직 전날이라, 오늘 주는 선물·로그인 보너스도 앞으로 받을 몫이다.
  // 이미 받았을 몫은 브라우저에서 게임 날짜로 다시 거른다 (incomesBetween)
  return (
    <>
      <div className="page-head">
        <h1>사료계산기</h1>
      </div>
      {targets.length === 0 ? (
        <p className="panel glass empty">gametora.com에서 앞으로의 픽업 일정을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.</p>
      ) : (
        <Calculator
          today={today}
          targets={targets}
          incomes={incomes.filter((i) => (i.claimKr ?? i.startKr) >= today && i.startKr <= until)}
          packs={packs.filter((s) => now < jewelPackEndsAt(s) && s.startKr <= until)}
          schedule={competitionSchedule(events).filter((s) => s.endKr >= today && s.startKr <= until)}
        />
      )}
    </>
  );
}
