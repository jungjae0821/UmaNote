import type { Metadata } from "next";
import { WebSiteJsonLd } from "@/components/JsonLd";
import { HeroCarousel, type HeroSlide } from "@/components/HeroCarousel";
import { Snow } from "@/components/Snow";
import { HomeWish } from "@/components/HomeWish";
import { ServerStatus } from "@/components/ServerStatus";
import { HomePickups, type HomeRace } from "@/components/HomePickups";
import { HomeLive } from "@/components/HomeLive";
import { getLiveStreams } from "@/lib/youtubeLive.server";
import { HomeOther, type HomeFreePull, type HomeOtherEvent, type HomeStory } from "@/components/HomeOther";
import { getFreePulls } from "@/lib/freePulls.server";
import { getServerNotices } from "@/lib/maintenanceStatus.server";
import { charIcon } from "@/lib/art";
import { formatMdTime, todayKr, untilText } from "@/lib/dates";
import { getCollabSlides } from "@/lib/collabSlides";
import { getUmaVideos, UMA_CHANNEL_URL } from "@/lib/youtube";
import { EVENT_KIND_NAME, getBanners, getCards, getCharacters, getEvents, hasEventDetail, type GameEvent } from "@/lib/gametora";
import { upcomingBirthdays } from "@/lib/birthdays";
import { OG_IMAGE, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import "./home.css";
import { fit } from "@/lib/img";

// 홈은 1시간마다 다시 그린다 (최근 영상도 1시간마다 새로 받음)
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: SITE_NAME, locale: "ko_KR", title: SITE_NAME, description: SITE_DESCRIPTION, url: "/", images: [OG_IMAGE] },
};

export const revalidate = 3600;

export default async function Home() {
  const today = todayKr();
  const cards = await getCards();
  const [banners, events, characters, videos, freePulls, serverNotices, liveStreams] = await Promise.all([
    getBanners(cards),
    getEvents(cards),
    getCharacters(),
    getUmaVideos(15),
    getFreePulls(),
    getServerNotices(),
    getLiveStreams(),
  ]);

  // 진행 중·다음 판정은 화면에서 서버 시각으로 1분마다 다시 한다 (캐시된 페이지라도 끝난 것이 남지 않게).
  // 여기서는 아직 끝나지 않은 후보만 넘긴다
  const now = Math.floor(Date.now() / 1000);
  const PER_LANE = 4;
  const regular = banners.filter((b) => !b.paidOnly && b.endTs >= now);
  const pickupBanners = [
    ...regular.filter((b) => b.lane === "train").slice(0, PER_LANE),
    ...regular.filter((b) => b.lane === "support").slice(0, PER_LANE),
  ].sort((a, b) => a.startTs - b.startTs);

  const stories: HomeStory[] = events
    .filter((e) => e.kind === "story" && e.endTs >= now)
    .slice(0, 4)
    .map((e) => ({
      id: e.id,
      name: e.name,
      kindName: EVENT_KIND_NAME.story,
      start: e.start,
      end: e.end,
      startTs: e.startTs,
      endTs: e.endTs,
      faces: (e.bonusCards ?? []).slice(0, 3).map((c) => c.art),
      rewardSupports: (e.rewardSupports ?? []).map((c) => ({ id: c.id, name: c.name, supportType: c.supportType })),
    }));
  // 경기·스토리가 아닌 이벤트 (마스터즈 챌린지·인자연구·트레이너 기능시험)
  const others: HomeOtherEvent[] = events
    .filter((e) => (e.kind === "masters" || e.kind === "research" || e.kind === "exam") && e.endTs >= now)
    .slice(0, 8)
    .map((e) => ({
      id: e.id,
      kindName: EVENT_KIND_NAME[e.kind],
      name: e.name,
      href: hasEventDetail(e.kind) ? `/events/${e.id}` : `/events#${e.id}`,
      start: e.start,
      end: e.end,
      startTs: e.startTs,
      endTs: e.endTs,
    }));
  const freePullRows: HomeFreePull[] = regular
    .filter((b) => (freePulls[b.id] ?? 0) > 0)
    .slice(0, 6)
    .map((b) => ({
      id: b.id,
      lane: b.lane,
      names: [...new Set(b.pickups.map((p) => p.card.name))].join(", ") || "픽업 정보 없음",
      faces: b.pickups.slice(0, 3).map((p) => p.card.art),
      total: freePulls[b.id],
      start: b.start,
      end: b.end,
      startTs: b.startTs,
      endTs: b.endTs,
    }));
  const races: HomeRace[] = events
    .filter((e) => (e.kind === "cm" || e.kind === "loh" || e.kind === "legend") && e.endTs >= now)
    .slice(0, 8)
    .map((e) => ({
      id: e.id,
      kindName: EVENT_KIND_NAME[e.kind],
      name: e.name,
      start: e.start,
      end: e.end,
      startTs: e.startTs,
      endTs: e.endTs,
      race: e.race && {
        ground: e.race.ground,
        distance: e.race.distance,
        track: e.race.track,
      },
      rivals: e.rivals,
    }));
  const birthdays = upcomingBirthdays(characters, today, 5);
  // 히어로 바탕은 보너스 캐릭터의 대표색으로
  const colorOf = (charId?: number) => characters.find((c) => c.charId === charId)?.color;
  const storyBackground = (e: GameEvent) => {
    const colors = (e.bonusCards ?? [])
      .slice(0, 2)
      .map((c) => colorOf(c.charId))
      .filter(Boolean);
    return colors.length ? `linear-gradient(120deg, ${colors[0]} 0%, ${colors[1] ?? colors[0]} 100%)` : undefined;
  };
  const collabSlides = getCollabSlides(now);
  // 스토리 이벤트와 배너가 있는 다른 이벤트 중 끝나지 않은 것. 진행 중인 것이 5개보다 적으면 화면에서 다음 예정으로 채운다
  const heroSlides: HeroSlide[] = [...collabSlides, ...events
    .filter((e) => (e.kind === "story" || e.banner) && e.endTs >= now)
    .slice(0, 12)
    .map((e) => ({
      id: e.id,
      kindName: EVENT_KIND_NAME[e.kind],
      name: e.name,
      start: e.start,
      end: e.end,
      startTs: e.startTs,
      endTs: e.endTs,
      art: e.kind === "story" ? e.art : undefined,
      banner: e.banner,
      background: e.kind === "story" ? storyBackground(e) : undefined,
      story: e.kind === "story",
    }))];

  return (
    <>
      <WebSiteJsonLd />
      <Snow today={today} />
      {/* 넓은 화면에서 꽉 채우지 않고 가운데에 모은다 */}
      <div className="home-wrap">
        <div className="page-head">
          <h1>진행 중인 컨텐츠</h1>
          <ServerStatus initial={serverNotices} serverNow={now} />
        </div>

        <div className="home">
          <HeroCarousel candidates={heroSlides} today={today} serverNow={now} />

          {/* 왼쪽 열: 픽업 가챠·경기 아래 남는 높이를 유튜브 영상이 채워 오른쪽 열과 높이를 맞춘다 */}
          <div className="home-main stack">
            <HomeLive initial={liveStreams} />
            <HomePickups banners={pickupBanners} races={races} today={today} serverNow={now} />

            {videos.length > 0 && (
              <section className="home-yt">
                <h2 className="section-title">공식 유튜브 최근 영상</h2>
                <div className="panel glass yt-list">
                  <div className="yt-fill">
                    {videos.map((v) => (
                      <a key={v.id} href={v.url} target="_blank" rel="noreferrer" className="yt">
                        <img {...fit(v.thumbnail, 120)} alt="" loading="lazy" />
                        <div>
                          <b>{v.title}</b>
                          <span>{formatMdTime(v.published)}</span>
                        </div>
                      </a>
                    ))}
                  </div>
                  <a href={UMA_CHANNEL_URL} target="_blank" rel="noreferrer" className="more">
                    채널에서 더 보기
                  </a>
                </div>
              </section>
            )}
          </div>

          {/* 오른쪽 열은 스크롤을 따라 내려온다 */}
          <aside className="home-side stack">
            <HomeOther stories={stories} others={others} freePulls={freePullRows} today={today} serverNow={now} />

            <HomeWish today={today} serverNow={now} />

            <section className="home-bd">
              <h2 className="section-title">다가오는 생일</h2>
              <div className="panel glass bd-list">
                <div className="bd-items">
                  {birthdays.map((b) => (
                    <div key={b.charId} className="bd">
                      <img {...fit(charIcon(b.charId), 40)} alt="" loading="lazy" />
                      <div>
                        <b>{b.name}</b>
                        <span>
                          {b.month}/{b.day}
                        </span>
                      </div>
                      <span className={`chip${b.until === 0 ? " urgent" : ""}`}>{untilText(b.until)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}
