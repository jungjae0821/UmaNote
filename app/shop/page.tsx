import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { todayKr } from "@/lib/dates";
import { getCards } from "@/lib/gametora";
import { getShopData } from "@/lib/shop.server";
import type { ScopeCard } from "@/lib/shopScope";
import { ShopView } from "./ShopView";
import "./shop.css";

export const metadata: Metadata = pageMeta("패키지", "우마무스메 한국서버 유료 선택권 팩과 확정 가챠 패키지 목록입니다.", "/shop");
// 날짜가 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다
export const revalidate = 21600;

export default async function ShopPage() {
  // 상품정보에는 사는 상품만 둔다. 미션·선물로 받는 무료 선택권·확정권은 스냅샷에만 남긴다
  // 범위 팝업에서 고를 수 있는 카드를 보여 주려고 ★3·SSR만 가볍게 넘긴다
  const [allCards, shop] = await Promise.all([getCards(), getShopData()]);
  const cards: ScopeCard[] = allCards
    .filter((c) => c.rarity === 3)
    .map((c) => ({ id: c.id, lane: c.lane, charId: c.charId, name: c.name, title: c.title, art: c.art, releaseJp: c.releaseJp, gacha: c.obtained === "gacha", supportType: c.supportType }));
  return (
    <>
      <div className="page-head">
        <h1>패키지</h1>
      </div>
      <ShopView items={shop.items.filter((i) => i.paid)} cards={cards} today={todayKr()} />
    </>
  );
}
