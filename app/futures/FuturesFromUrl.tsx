"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { unpackBanners, type PackedBanners } from "@/lib/bannerView";
import { FuturesView } from "./FuturesView";

const useBanners = (packed: PackedBanners) => useMemo(() => unpackBanners(packed), [packed]);

/** 미리 만든 HTML에 들어가는 배너를 고르지 않은 화면 */
export function FuturesFallback({ packed, today, serverNow }: { packed: PackedBanners; today: number; serverNow: number }) {
  return <FuturesView banners={useBanners(packed)} today={today} serverNow={serverNow} initialBanner={null} />;
}

/** ?banner=는 브라우저에서 읽는다. 서버가 주소를 읽으면 페이지를 미리 만들어 둘 수 없어서다 */
export function FuturesFromUrl({ packed, today, serverNow }: { packed: PackedBanners; today: number; serverNow: number }) {
  const banners = useBanners(packed);
  const param = useSearchParams().get("banner");
  const selected = param ? Number(param) : null;
  const initialBanner = Number.isFinite(selected) ? selected : null;
  return <FuturesView key={initialBanner ?? "none"} banners={banners} today={today} serverNow={serverNow} initialBanner={initialBanner} />;
}
