"use client";

import Link from "next/link";
import { Fragment, useLayoutEffect, useRef } from "react";
import { formatMd } from "@/lib/dates";
import type { SupportType } from "@/lib/gametora";
import { useNow, useToday } from "@/lib/useToday";
import { Live } from "./Live";
import { SupportTypeIcon } from "./SupportTypeIcon";

type Period = { start: number; end: number; startTs: number; endTs: number };

export type HomeStory = Period & {
  id: string;
  name: string;
  kindName: string;
  /** 보너스 육성 카드 얼굴 */
  faces: string[];
  rewardSupports: { id: number; name: string; supportType?: SupportType }[];
};

export type HomeOtherEvent = Period & { id: string; kindName: string; name: string; href: string };

export type HomeFreePull = Period & { id: number; lane: "train" | "support"; names: string; faces: string[]; total: number };

/** 기타 이벤트·무료 뽑기는 이 일수 안에 시작하는 것까지 */
const AHEAD_DAYS = 45;
const OTHER_MAX = 3;
const FREE_MAX = 2;
/** 픽업 가챠와 나란히 놓여 패널이 늘어나는 폭. home.css의 2단 배치 조건과 같다 */
const SIDE_BY_SIDE = "(min-width: 1600px)";

const isLive = (p: Period, now: number) => p.startTs <= now && now <= p.endTs;

function RewardNames({ cards }: { cards: HomeStory["rewardSupports"] }) {
  return cards.map((c, i) => (
    <Fragment key={c.id}>
      {i > 0 && ", "}
      <SupportTypeIcon type={c.supportType} />
      {c.name} (서포트 카드)
    </Fragment>
  ));
}

function Faces({ urls }: { urls: string[] }) {
  if (urls.length === 0) return null;
  return (
    <span className="next-faces">
      {urls.slice(0, 3).map((u) => (
        <img key={u} src={u} alt="" loading="lazy" />
      ))}
    </span>
  );
}

/**
 * 홈의 "그 외 컨텐츠" 칸. 스토리 이벤트 보상·다음 이벤트, 경기가 아닌 이벤트(마스터즈 챌린지·인자연구 등), 무료 뽑기를 모은다.
 * 캐시된 페이지에서도 끝난 것이 남지 않게 서버 시각으로 1분마다 다시 고른다
 */
export function HomeOther({
  stories,
  others,
  freePulls,
  today: serverToday,
  serverNow,
}: {
  /** 끝나지 않은 스토리 이벤트 (시작 순) */
  stories: HomeStory[];
  /** 끝나지 않은, 경기가 아닌 이벤트 (시작 순) */
  others: HomeOtherEvent[];
  /** 끝나지 않은, 무료 뽑기가 붙은 픽업 (시작 순) */
  freePulls: HomeFreePull[];
  today: number;
  /** 페이지를 그린 시각(초). 서버 시각을 받기 전 첫 화면은 이 시각으로 골라 hydration을 맞춘다 */
  serverNow: number;
}) {
  const today = useToday(serverToday);
  const now = useNow() ?? serverNow;
  const soon = (p: Period) => p.endTs >= now && p.start <= today + AHEAD_DAYS;

  const liveStory = stories.find((e) => isLive(e, now));
  const upcoming = stories.filter((e) => e.startTs > now);
  const nextStory = upcoming[0];
  const otherRows = others.filter(soon).slice(0, OTHER_MAX);
  const freeRows = freePulls.filter(soon).slice(0, FREE_MAX);

  // 픽업 가챠 옆에서 패널이 늘어나 남는 칸은 다음 항목으로 채운다. 시작이 이른 것부터 들어간다
  const notEnded = (p: Period) => p.endTs >= now;
  const laterStories = upcoming.slice(1);
  const otherExtra = others.filter(notEnded).filter((e) => !otherRows.includes(e));
  const freeExtra = freePulls.filter(notEnded).filter((b) => !freeRows.includes(b));
  const fillOrder: Period[] = [...laterStories, ...otherExtra, ...freeExtra].sort((a, b) => a.startTs - b.startTs);
  const rank = (p: Period) => fillOrder.indexOf(p);

  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const pickup = panel?.closest(".home-main")?.querySelector(".home-pickup");
    if (!panel) return;
    const wide = window.matchMedia(SIDE_BY_SIDE);
    const fit = () => {
      const extras = [...panel.querySelectorAll<HTMLElement>("[data-extra]")].sort(
        (a, b) => Number(a.dataset.extra) - Number(b.dataset.extra),
      );
      extras.forEach((el) => el.classList.remove("is-shown"));
      if (!wide.matches) return;
      // 기본 항목만 둔 높이(픽업 가챠 패널에 맞춰 늘어난 높이)를 넘지 않을 때까지 하나씩 넣는다
      const height = panel.offsetHeight;
      for (const el of extras) {
        el.classList.add("is-shown");
        if (panel.offsetHeight > height) {
          el.classList.remove("is-shown");
          break;
        }
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (pickup) ro.observe(pickup);
    wide.addEventListener("change", fit);
    return () => {
      ro.disconnect();
      wide.removeEventListener("change", fit);
    };
  });

  const hasReward = liveStory && liveStory.rewardSupports.length > 0;
  if (!hasReward && !nextStory && otherRows.length === 0 && freeRows.length === 0) return null;

  return (
    <section className="home-other">
      <h2 className="section-title">그 외 컨텐츠</h2>
      <div ref={panelRef} className="panel glass rows">
        {liveStory && hasReward && (
          <div className="row">
            <b className="row-label">이벤트 보상</b>
            <div>
              <p className="row-name">
                <RewardNames cards={liveStory.rewardSupports} />
              </p>
              <p className="row-sub">{liveStory.name} 보상</p>
            </div>
            <Live start={liveStory.start} end={liveStory.end} today={today} startTs={liveStory.startTs} endTs={liveStory.endTs} />
          </div>
        )}
        {nextStory && (
          <div className="row">
            <b className="row-label">다음 이벤트</b>
            <Faces urls={nextStory.faces} />
            <div>
              <p className="row-name">{nextStory.name}</p>
              <p className="row-sub">
                {nextStory.kindName} · {formatMd(nextStory.start)} ~ {formatMd(nextStory.end)}
              </p>
              {nextStory.rewardSupports.length > 0 && (
                <p className="row-sub">
                  보상 <RewardNames cards={nextStory.rewardSupports} />
                </p>
              )}
            </div>
            <Live start={nextStory.start} end={nextStory.end} today={today} startTs={nextStory.startTs} endTs={nextStory.endTs} />
          </div>
        )}
        {laterStories.map((e) => (
          <div key={e.id} className="row row-extra" data-extra={rank(e)}>
            <b className="row-label">이후 이벤트</b>
            <Faces urls={e.faces} />
            <div>
              <p className="row-name">{e.name}</p>
              <p className="row-sub">
                {e.kindName} · {formatMd(e.start)} ~ {formatMd(e.end)}
              </p>
            </div>
            <Live start={e.start} end={e.end} today={today} startTs={e.startTs} endTs={e.endTs} />
          </div>
        ))}
        {[...otherRows, ...otherExtra].map((e) => (
          <Link
            key={e.id}
            href={e.href}
            className={otherRows.includes(e) ? "row" : "row row-extra"}
            data-extra={otherRows.includes(e) ? undefined : rank(e)}
          >
            <b className="row-label">{e.kindName}</b>
            <div>
              <p className="row-name">{e.name}</p>
              <p className="row-sub">
                {formatMd(e.start)} ~ {formatMd(e.end)}
              </p>
            </div>
            <Live start={e.start} end={e.end} today={today} startTs={e.startTs} endTs={e.endTs} />
          </Link>
        ))}
        {[...freeRows, ...freeExtra].map((b) => (
          <Link
            key={b.id}
            href={`/futures?banner=${b.id}`}
            className={freeRows.includes(b) ? "row" : "row row-extra"}
            data-extra={freeRows.includes(b) ? undefined : rank(b)}
          >
            <b className="row-label">무료 뽑기</b>
            <Faces urls={b.faces} />
            <div>
              <p className="row-name">{b.names}</p>
              <p className="row-sub">
                {b.lane === "train" ? "육성" : "서포트"} 픽업 · 최대 {b.total}회 무료 · {formatMd(b.start)} ~ {formatMd(b.end)}
              </p>
            </div>
            <Live start={b.start} end={b.end} today={today} startTs={b.startTs} endTs={b.endTs} />
          </Link>
        ))}
      </div>
    </section>
  );
}
