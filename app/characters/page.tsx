import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { getBanners, getCards, getPendingCards } from "@/lib/gametora";
import { krRelease } from "@/lib/release";
import { CharactersView, type ListCard } from "./CharactersView";

export const metadata: Metadata = pageMeta("도감", "우마무스메 육성 우마무스메와 서포트 카드를 검색하고 스킬·적성·한국서버 출시일을 확인합니다.", "/characters");
// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

export default async function CharactersPage() {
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
      releaseAt: kr.releaseAt,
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
      releaseAt: p.startTs,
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
      <CharactersView cards={cards} serverNow={Math.floor(Date.now() / 1000)} />
    </>
  );
}
