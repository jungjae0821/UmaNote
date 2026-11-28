import type { Metadata } from "next";
import { Suspense } from "react";
import { toViewBanner } from "@/lib/bannerView";
import { todayKr } from "@/lib/dates";
import { getFreePulls } from "@/lib/freePulls.server";
import { getBanners } from "@/lib/gametora";
import { FuturesFromUrl } from "./FuturesFromUrl";
import { FuturesView } from "./FuturesView";

export const metadata: Metadata = { title: "미래시" };
// 날짜·픽업이 바뀌는 한국시간 0시·12시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 43200;

export default async function FuturesPage() {
  const today = todayKr();
  // 한국 일정 뒤로는 일본서버 픽업(셀렉트 픽업 포함)을 +476일로 옮겨 "날짜 예상"으로 이어 붙인다
  const [banners0, freePulls] = await Promise.all([getBanners(undefined, { jpProjection: true }), getFreePulls()]);
  const banners = banners0.map((b) => toViewBanner(b, freePulls[b.id] ?? 0));
  return (
    <>
      <div className="page-head">
        <h1>미래시</h1>
      </div>
      {/* 미리 만든 HTML에는 배너를 고르지 않은 화면이 들어가고, 브라우저에서 주소를 읽어 바꾼다 */}
      <Suspense fallback={<FuturesView banners={banners} today={today} initialBanner={null} />}>
        <FuturesFromUrl banners={banners} today={today} />
      </Suspense>
    </>
  );
}
