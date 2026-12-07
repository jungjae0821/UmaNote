import Link from "next/link";
import { formatFull, formatMdTime, showEstimate } from "@/lib/dates";
import { EVENT_KIND_NAME, type Course, type GameEvent, type LegendRival } from "@/lib/gametora";
import { CONDITION, DISTANCE, INOUT, SEASON, STAT, TIME, TURN, WEATHER } from "./CourseView";
import type { mastersEdition } from "./MastersRaces";

type Edition = NonNullable<ReturnType<typeof mastersEdition>>;

/** 종류마다 어떤 이벤트인지 한 줄 */
const KIND_INTRO: Partial<Record<GameEvent["kind"], string>> = {
  cm: "챔피언스 미팅은 회차마다 정해진 경기장·거리·날씨에 맞춰 육성한 우마무스메로 다른 트레이너와 순위를 겨루는 대회형 이벤트입니다.",
  loh: "리그 오브 히어로즈는 정해진 코스에서 다른 트레이너의 우마무스메와 경주하며 리그 등급을 올리는 경쟁 이벤트입니다.",
  legend: "레전드 레이스는 기간마다 바뀌는 강력한 레전드 우마무스메에게 도전하는 이벤트입니다.",
  masters: "마스터즈 챌린지는 육성 시나리오 안에서 정해진 레이스의 보스 우마무스메와 겨루는 도전형 이벤트입니다.",
};

const STATS5 = ["스피드", "스태미나", "파워", "근성", "지능"];
const days = (e: GameEvent) => e.end - e.start + 1;
const particle = (word: string, withBatchim: string, without: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? withBatchim : without;
};

function scheduleText(e: GameEvent, today: number): string {
  const range = `${formatFull(e.start)} ${formatMdTime(e.startTs).split(" ")[1]}부터 ${formatFull(e.end)} ${formatMdTime(e.endTs).split(" ")[1]}까지 ${days(e)}일 동안`;
  const tense = e.end < today ? "열렸습니다" : e.start > today ? "열릴 예정입니다" : "열리고 있습니다";
  const est = showEstimate(!!e.estimated, e.start) ? " 한국서버 일정이 아직 발표되지 않아, 일본서버 개최일에 두 서버의 차이(476일)를 더해 예상한 날짜입니다." : "";
  return `우마무스메 한국서버의 「${e.name}」 이벤트는 ${range} ${tense}.${est}`;
}

function raceText(e: GameEvent, course?: Course): string[] {
  const r = e.race;
  if (!r) return [];
  const out: string[] = [];
  const where = r.track ? `${r.track} 경기장 ` : "";
  const notes = course ? [DISTANCE[course.distance], TURN[course.turn], INOUT[course.inout]].filter(Boolean) : [];
  out.push(`경기는 ${where}${r.ground} ${r.distance}m${notes.length ? `(${notes.join(", ")})` : ""} 코스에서 치러집니다.`);
  const cond = [
    r.season ? `계절 ${SEASON[r.season]}` : "",
    r.weather ? `날씨 ${WEATHER[r.weather]}` : "",
    r.condition ? `마장 상태 ${CONDITION[r.condition]}` : "",
    r.time ? `시간대 ${TIME[r.time]}` : "",
  ].filter(Boolean);
  if (cond.length) out.push(`조건은 ${cond.join(", ")}입니다.`);
  if (course) {
    const th = course.statThresholds.map((s) => STAT[s]).filter(Boolean);
    if (th.length) out.push(`이 코스의 기준 스탯은 ${th.join("·")}이며, 스킬 발동 조건과 육성 목표를 정할 때 참고하면 좋습니다.`);
    out.push(`코너 ${course.corners.length}곳, 직선 ${course.straights.length}곳${course.slopes.length ? `, 언덕 ${course.slopes.length}곳` : ", 언덕 없음"}으로 구성되어 있습니다.`);
  }
  return out;
}

function legendText(rivals: LegendRival[]): string[] {
  const named = rivals.filter((r) => r.card);
  if (!named.length) return [];
  const out = [`상대는 ${named.map((r) => `[${r.card!.title}] ${r.card!.name}`).join(", ")}이며 상대마다 열리는 기간이 다릅니다.`];
  for (const r of named) {
    if (r.stats.length < 5) continue;
    const top = r.stats.indexOf(Math.max(...r.stats));
    const total = r.stats.reduce((a, b) => a + b, 0);
    out.push(`${r.card!.name}${particle(r.card!.name, "은", "는")} ${formatMdTime(r.startTs)}부터 도전할 수 있고, 능력치 합계는 ${total}, 가장 높은 능력치는 ${STATS5[top]} ${r.stats[top]}입니다.`);
  }
  return out;
}

function mastersText(ed: Edition): string[] {
  const bosses = ed.races.map((r) => r.boss.name).filter(Boolean);
  return [
    `이번 회차의 시나리오는 「${ed.scenario}」이고, 레이스 ${ed.races.length}개가 준비되어 있습니다.`,
    bosses.length ? `보스는 ${[...new Set(bosses)].join(", ")}입니다.` : "",
  ].filter(Boolean);
}

/** 이벤트 상세 아래쪽 설명 글(기본으로 접힘)과 같은 종류의 이전·다음 회차 링크 */
export function EventAbout({
  e,
  all,
  today,
  course,
  rivals,
  edition,
}: {
  e: GameEvent;
  all: GameEvent[];
  today: number;
  course?: Course;
  rivals?: LegendRival[];
  edition?: Edition;
}) {
  const kindName = EVENT_KIND_NAME[e.kind];
  const sameKind = all.filter((x) => x.kind === e.kind).sort((a, b) => a.startTs - b.startTs);
  const i = sameKind.findIndex((x) => x.id === e.id);
  const prev = i > 0 ? sameKind[i - 1] : undefined;
  const next = i >= 0 && i < sameKind.length - 1 ? sameKind[i + 1] : undefined;

  const paragraphs = [
    [scheduleText(e, today), KIND_INTRO[e.kind] ?? ""].filter(Boolean).join(" "),
    raceText(e, course).join(" "),
    rivals ? legendText(rivals).join(" ") : "",
    edition ? mastersText(edition).join(" ") : "",
    i >= 0 ? `우마노트에 등록된 ${kindName} ${sameKind.length}회 중 ${i + 1}번째 일정입니다.` : "",
  ].filter(Boolean);

  return (
    <details className="evd-about-wrap">
      <summary>
        <h2 className="section-title">이벤트 정보</h2>
      </summary>
      <div className="panel glass evd-about">
        {paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        {(prev || next) && (
          <nav className="evd-nav" aria-label={`${kindName} 다른 회차`}>
            {prev ? (
              <Link href={`/events/${prev.id}`}>
                <span>이전 회차</span>
                <b>{prev.name}</b>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link href={`/events/${next.id}`} className="next">
                <span>다음 회차</span>
                <b>{next.name}</b>
              </Link>
            )}
          </nav>
        )}
      </div>
    </details>
  );
}
