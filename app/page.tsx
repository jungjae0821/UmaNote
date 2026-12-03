import { Fragment } from "react";
import { HeroCarousel, type HeroSlide } from "@/components/HeroCarousel";
import { HomeJewels } from "@/components/HomeJewels";
import { Live } from "@/components/Live";
import { HomePickups, type HomeRace } from "@/components/HomePickups";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import { charIcon } from "@/lib/art";
import { formatMd, formatMdTime, todayKr, untilText } from "@/lib/dates";
import { getUmaVideos, UMA_CHANNEL_URL } from "@/lib/youtube";
import { EVENT_KIND_NAME, getBanners, getCards, getCharacters, getEvents, type GameEvent } from "@/lib/gametora";
import { upcomingBirthdays } from "@/lib/birthdays";
import "./home.css";

// 홈은 1시간마다 다시 그린다 (최근 영상도 1시간마다 새로 받음)
export const revalidate = 3600;

// 이벤트는 날짜 중간(예: 04:59)에 끝나기도 해서 시각으로 판정한다
const isLive = (e: { startTs: number; endTs: number }, now: number) => e.startTs <= now && now <= e.endTs;

export default async function Home() {
  const today = todayKr();
  const cards = await getCards();
  const [banners, events, characters, videos] = await Promise.all([getBanners(cards), getEvents(cards), getCharacters(), getUmaVideos()]);

  // 진행 중·다음 판정은 화면에서 서버 시각으로 1분마다 다시 한다 (캐시된 페이지라도 끝난 것이 남지 않게).
  // 여기서는 아직 끝나지 않은 후보만 넘긴다
  const now = Math.floor(Date.now() / 1000);
  const PER_LANE = 4;
  const regular = banners.filter((b) => !b.paidOnly && b.endTs >= now);
  const pickupBanners = [
    ...regular.filter((b) => b.lane === "train").slice(0, PER_LANE),
    ...regular.filter((b) => b.lane === "support").slice(0, PER_LANE),
  ].sort((a, b) => a.startTs - b.startTs);

  const story = events.filter((e) => e.kind === "story");
  const liveStory = story.find((e) => isLive(e, now));
  const nextStory = story.find((e) => e.startTs > now);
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
  // 스토리 이벤트와 배너가 있는 다른 이벤트 중 끝나지 않은 것. 진행 중인 것이 3개보다 적으면 화면에서 다음 예정으로 채운다
  const heroSlides: HeroSlide[] = events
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
    }));

  return (
    <>
      <div className="page-head">
        <h1>진행 중인 컨텐츠</h1>
      </div>

      <div className="home">
        <HeroCarousel candidates={heroSlides} today={today} serverNow={now} />

        {/* 오른쪽 열은 스크롤을 따라 내려온다 */}
        <aside className="home-side stack">
          <section className="home-bd">
            <h2 className="section-title">다가오는 생일</h2>
            <div className="panel glass bd-list">
              <div className="bd-items">
                {birthdays.map((b) => (
                  <div key={b.charId} className="bd">
                    <img src={charIcon(b.charId)} alt="" loading="lazy" />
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

          {videos.length > 0 && (
            <section className="home-yt">
              <h2 className="section-title">공식 유튜브 최근 영상</h2>
              <div className="panel glass yt-list">
                {videos.map((v) => (
                  <a key={v.id} href={v.url} target="_blank" rel="noreferrer" className="yt">
                    <img src={v.thumbnail} alt="" loading="lazy" />
                    <div>
                      <b>{v.title}</b>
                      <span>{formatMdTime(v.published)}</span>
                    </div>
                  </a>
                ))}
                <a href={UMA_CHANNEL_URL} target="_blank" rel="noreferrer" className="more">
                  채널에서 더 보기
                </a>
              </div>
            </section>
          )}

          <section className="home-jw">
            <h2 className="section-title">내 쥬얼</h2>
            <HomeJewels today={today} />
          </section>
        </aside>

        <div className="home-main stack">
          <HomePickups banners={pickupBanners} races={races} today={today} serverNow={now} />

          <section className="home-other">
            <h2 className="section-title">그 외 컨텐츠</h2>
            <div className="panel glass rows">
              {liveStory && (liveStory.rewardSupports ?? []).length > 0 && (
                <div className="row">
                  <b className="row-label">이벤트 보상</b>
                  <div>
                    <p className="row-name">
                      {liveStory.rewardSupports!.map((c, i) => (
                        <Fragment key={c.id}>
                          {i > 0 && ", "}
                          <SupportTypeIcon type={c.supportType} />
                          {c.name} (서포트 카드)
                        </Fragment>
                      ))}
                    </p>
                    <p className="row-sub">{liveStory.name} 보상</p>
                  </div>
                  <Live start={liveStory.start} end={liveStory.end} today={today} startTs={liveStory.startTs} endTs={liveStory.endTs} />
                </div>
              )}
              {nextStory && (
                <div className="row">
                  <b className="row-label">다음 이벤트</b>
                  <div>
                    <p className="row-name">{nextStory.name}</p>
                    <p className="row-sub">
                      {EVENT_KIND_NAME.story} · {formatMd(nextStory.start)} ~ {formatMd(nextStory.end)}
                    </p>
                  </div>
                  <Live start={nextStory.start} end={nextStory.end} today={today} startTs={nextStory.startTs} endTs={nextStory.endTs} />
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
