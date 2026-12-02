import type { Metadata } from "next";
import { todayKr } from "@/lib/dates";
import { getBanners, getCards, getPendingCards } from "@/lib/gametora";
import { krRelease } from "@/lib/release";
import { CharactersView, type ListCard } from "./CharactersView";

export const metadata: Metadata = { title: "도감" };
// 날짜·픽업이 바뀌는 한국시간 0시·12시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 43200;

export default async function CharactersPage() {
  const today = todayKr();
  const all = await getCards();
  const [banners, pending] = await Promise.all([getBanners(all), getPendingCards(all)]);
  const cards: ListCard[] = all.map((c) => {
    const kr = krRelease(c, banners);
    return {
      id: c.id,
      lane: c.lane,
      name: c.name,
      title: c.title,
      rarity: c.rarity,
      art: c.art,
      releaseKr: kr.day,
      newUntil: kr.newUntil,
      obtained: c.obtained,
      supportType: c.supportType,
      aptitude: c.aptitude,
    };
  });
  // 일본 공식 공지에만 있는 새 카드: 카드 자료가 들어오기 전까지 이름·희귀도·예상 출시일만 있는 기본 틀로 넣는다
  for (const p of pending) {
    cards.push({
      id: p.id ?? -p.bannerId,
      lane: p.lane,
      name: p.name,
      title: p.title,
      rarity: p.rarity,
      art: p.art,
      releaseKr: p.start,
      newUntil: p.endTs,
      obtained: "gacha",
      href: p.href,
      pending: true,
    });
  }
  return (
    <>
      <div className="page-head">
        <h1>도감</h1>
      </div>
      <CharactersView cards={cards} today={today} serverNow={Math.floor(Date.now() / 1000)} />
    </>
  );
}
