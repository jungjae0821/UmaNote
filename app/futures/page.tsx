import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { Suspense } from "react";
import { packBanners, stepUpBanner, toViewBanner } from "@/lib/bannerView";
import { todayKr } from "@/lib/dates";
import { getFreePulls } from "@/lib/freePulls.server";
import { getBanners } from "@/lib/gametora";
import { getShopData } from "@/lib/shop.server";
import { FuturesFallback, FuturesFromUrl } from "./FuturesFromUrl";

export const metadata: Metadata = pageMeta("미래시", "우마무스메 한국서버 픽업 가챠 예상 일정. 일본서버 일정을 476일 뒤 한국서버 날짜로 바꿔 월별로 보여 줍니다.", "/futures");
// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

export default async function FuturesPage() {
  const today = todayKr();
  const now = Math.floor(Date.now() / 1000);
  // 한국 일정 뒤로는 일본서버 픽업(셀렉트 픽업 포함)을 +476일로 옮겨 "날짜 예상"으로 이어 붙인다
  const [banners0, freePulls, shop] = await Promise.all([getBanners(undefined, { jpProjection: true }), getFreePulls(), getShopData()]);
  // 셀렉트 스텝업은 gametora·umapyoi 픽업 일정에 없어서 일본 공지로 만든 스냅샷을 이어 붙인다
  const banners = [...banners0.map((b) => toViewBanner(b, freePulls[b.id] ?? 0)), ...shop.stepUps.map(stepUpBanner)].sort((a, b) => a.startTs - b.startTs || a.id - b.id);
  const packed = packBanners(banners);
  return (
    <>
      <div className="page-head">
        <h1>미래시</h1>
      </div>
      {/* 미리 만든 HTML에는 배너를 고르지 않은 화면이 들어가고, 브라우저에서 주소를 읽어 바꾼다 */}
      <Suspense fallback={<FuturesFallback packed={packed} today={today} serverNow={now} />}>
        <FuturesFromUrl packed={packed} today={today} serverNow={now} />
      </Suspense>
    </>
  );
}
