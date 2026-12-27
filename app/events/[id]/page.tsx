import type { Metadata } from "next";
import { BreadcrumbJsonLd } from "@/components/JsonLd";
import { pageMeta } from "@/lib/site";
import { HoverLink } from "@/components/HoverLink";
import { notFound } from "next/navigation";
import { Live } from "@/components/Live";
import { formatMdTime, formatFull, todayKr, showEstimate } from "@/lib/dates";
import {
  cardIndex,
  EVENT_KIND_NAME,
  getCards,
  getCourse,
  getEvents,
  getLegendRivals,
  hasEventDetail,
  type Course,
  type GameEvent,
} from "@/lib/gametora";
import { CONDITION, CourseSection, RacePanel, WEATHER } from "./CourseView";
import { CmPicks, cmPicksOf } from "./CmPicks";
import { EventAbout } from "./EventAbout";
import { Hisoka } from "./Hisoka";
import { LegendRivals } from "./LegendRivals";
import { MastersRaces, mastersEdition } from "./MastersRaces";
import "../events.css";
import "./detail.css";
import { cache } from "react";
import { fit } from "@/lib/img";

/** 한 요청 안에서 이벤트 목록을 여러 번 쓰므로 한 번만 만든다 */
const eventsOnce = cache(() => getEvents());

// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

export function generateStaticParams() {
  return [];
}

async function findEvent(id: string): Promise<GameEvent | undefined> {
  return (await eventsOnce()).find((e) => e.id === id && hasEventDetail(e.kind));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = (await params).id;
  const e = await findEvent(id);
  if (!e) return { title: "이벤트" };
  const when = `${formatFull(e.start)} ~ ${formatFull(e.end)}${e.estimated ? " (한국서버 예상)" : ""}`;
  const race = e.race ? ` ${e.race.ground} ${e.race.distance}m${e.race.track ? `(${e.race.track})` : ""}.` : "";
  return pageMeta(e.name, `우마무스메 한국서버 ${EVENT_KIND_NAME[e.kind]} 「${e.name}」 ${when}.${race}`, `/events/${id}`);
}

const timeOf = (ts: number) => formatMdTime(ts).split(" ")[1];
const numId = (e: GameEvent) => Number(e.id.split("-")[1]);

/** 챔미·리오히: 경기 조건, 코스 구조, 같은 코스를 쓴 다른 이벤트 */
async function RaceEventBody({ e, course }: { e: GameEvent; course?: Course }) {
  const race = e.race;
  const sameCourse = race?.courseSet
    ? (await eventsOnce()).filter((x) => x.id !== e.id && x.race?.courseSet === race.courseSet && (x.kind === "cm" || x.kind === "loh"))
    : [];
  const picks = e.kind === "cm" ? cmPicksOf(numId(e)) : undefined;
  return (
    <>
      {picks && <CmPicks entry={picks} train={cardIndex(await getCards()).train} />}
      {course && <CourseSection c={course} />}
      {e.kind === "loh" && <Hisoka />}
      {sameCourse.length > 0 && (
        <section>
          <h2 className="section-title">같은 코스의 다른 이벤트</h2>
          <ul className="panel glass ev-list">
            {sameCourse.map((x) => (
              <li key={x.id} className="evd-same">
                <HoverLink href={`/events/${x.id}`}>
                  <span className={`ev-kind k-${x.kind}`}>{EVENT_KIND_NAME[x.kind]}</span>
                  <b>{x.name}</b>
                  <span className="ev-period">
                    {formatFull(x.start)}
                    {x.race?.weather ? ` · ${WEATHER[x.race.weather]}` : ""}
                    {x.race?.condition ? ` · ${CONDITION[x.race.condition]}` : ""}
                  </span>
                </HoverLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

async function MastersBody({ edition }: { edition: NonNullable<ReturnType<typeof mastersEdition>> }) {
  const train = (await getCards()).filter((c) => c.lane === "train");
  return <MastersRaces edition={edition} train={train} />;
}

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const e = await findEvent((await params).id);
  if (!e) notFound();
  const today = todayKr();
  const isRace = e.kind === "cm" || e.kind === "loh";
  const course = isRace && e.race?.courseSet ? await getCourse(e.race.courseSet) : undefined;
  const rivals = e.kind === "legend" ? await getLegendRivals(numId(e)) : undefined;
  const edition = e.kind === "masters" ? mastersEdition(numId(e)) : undefined;

  return (
    <>
      <BreadcrumbJsonLd items={[{ name: "이벤트", path: "/events" }, { name: e.name, path: `/events/${e.id}` }]} />
      <div className="page-head">
        <h1>{e.name}</h1>
      </div>
      <div className="stack">
        <section className="evd-top">
          {e.banner && <img className="evd-banner" {...fit(e.banner, 800)} alt="" />}
          <div className={isRace && e.race ? "evd-boxes evd-pair" : "evd-boxes"}>
            <div className="panel glass evd-box">
              <div className="ev-card-top">
                <span className={`ev-kind k-${e.kind}`}>{EVENT_KIND_NAME[e.kind]}</span>
                <Live start={e.start} end={e.end} today={today} startTs={e.startTs} endTs={e.endTs} />
              </div>
              <p className="evd-period">
                <span>
                  {formatFull(e.start)} {timeOf(e.startTs)}
                </span>
                <span className="evd-tilde">~</span>
                <span className="evd-end-label">종료</span>
                <span>
                  {formatFull(e.end)} {timeOf(e.endTs)}
                </span>
                {showEstimate(!!e.estimated, e.start) && <span className="tag">날짜 예상</span>}
              </p>
            </div>
            {isRace && e.race && <RacePanel race={e.race} course={course} />}
          </div>
        </section>

        {isRace && <RaceEventBody e={e} course={course} />}
        {rivals && <LegendRivals rivals={rivals} today={today} />}
        {edition && <MastersBody edition={edition} />}
        <EventAbout e={e} all={await eventsOnce()} today={today} course={course} rivals={rivals} edition={edition} />
      </div>
    </>
  );
}
