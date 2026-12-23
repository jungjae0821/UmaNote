import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { todayKr } from "@/lib/dates";
import { getEvents, hasEventDetail } from "@/lib/gametora";
import { EventsView, type ViewEvent } from "./EventsView";

export const metadata: Metadata = pageMeta("이벤트", "우마무스메 한국서버 진행 중·예정 이벤트와 챔피언스 미팅·리그 오브 히어로즈 경기 일정을 봅니다.", "/events");
// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

export default async function EventsPage() {
  const today = todayKr();
  const events: ViewEvent[] = (await getEvents()).map((e) => ({
    kind: e.kind,
    id: e.id,
    name: e.name,
    start: e.start,
    end: e.end,
    startTs: e.startTs,
    endTs: e.endTs,
    race: e.race,
    bonus: (e.bonusCards ?? []).map((c) => ({ id: c.id, name: c.name, art: c.art, lane: c.lane })),
    rewards: (e.rewardSupports ?? []).map((c) => ({ id: c.id, name: c.name, art: c.art, lane: c.lane, supportType: c.supportType })),
    rivals: (e.rivals ?? []).map((c) => ({ id: c.id, name: c.name, art: c.art, lane: c.lane })),
    estimated: e.estimated,
    detail: hasEventDetail(e.kind),
  }));
  return (
    <>
      <div className="page-head">
        <h1>이벤트</h1>
      </div>
      <EventsView events={events} today={today} serverNow={Math.floor(Date.now() / 1000)} />
    </>
  );
}
