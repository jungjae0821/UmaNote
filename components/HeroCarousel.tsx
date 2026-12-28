"use client";

import { useEffect, useRef, useState } from "react";
import { formatMd } from "@/lib/dates";
import { Live } from "./Live";
import { useNow, useToday } from "@/lib/useToday";
import { fit } from "@/lib/img";
import { afterLoad } from "@/lib/afterLoad";
import { useVideoPlaying } from "@/lib/videoPlaying";

export type HeroSlide = {
  id: string;
  kindName: string;
  name: string;
  start: number;
  end: number;
  startTs: number;
  endTs: number;
  /** 스토리 이벤트 일러스트(박스를 꽉 채운다) */
  art?: string;
  /** 일러스트를 자르지 않고 통째로 보인다 (콜라보 배너처럼 글자가 든 그림) */
  whole?: boolean;
  /** 공지 배너(936×228). 흐린 배경 위 가운데에 놓는다 */
  banner?: string;
  background?: string;
  /** 스토리 이벤트. 진행 중인 것끼리는 맨 앞에 둔다 */
  story: boolean;
  /** 콜라보처럼 직접 넣은 장. 끝나기 전까지는 예정이어도 늘 맨 앞에 둔다 */
  pinned?: boolean;
};

/** 휴대폰에서는 그림이 이보다 좁게 보이니 작은 것을 고르게 한다 */
const ART_SIZES = "(max-width: 640px) 280px, 480px";
const BANNER_SIZES = "(max-width: 640px) 360px, 480px";

const INTERVAL = 4000;
/** 보여 줄 최대 장 수. 진행 중인 이벤트가 이보다 적으면 다음 예정 이벤트로 채운다 */
const MAX_SLIDES = 5;

/**
 * 지금 시각에 보여 줄 장. 끝난 이벤트는 빼고, 진행 중인 것(스토리 먼저, 일찍 끝나는 순) 뒤에
 * 모자란 만큼 시작이 가까운 예정 이벤트를 붙인다
 */
function pickSlides(candidates: HeroSlide[], now: number): HeroSlide[] {
  const pinned = candidates.filter((s) => s.pinned && now <= s.endTs);
  return [...pinned, ...pickRest(candidates.filter((s) => !s.pinned), now, MAX_SLIDES - pinned.length)];
}

function pickRest(candidates: HeroSlide[], now: number, max: number): HeroSlide[] {
  if (max <= 0) return [];
  const live = candidates.filter((s) => s.startTs <= now && now <= s.endTs).sort((a, b) => Number(b.story) - Number(a.story) || a.endTs - b.endTs);
  if (live.length >= max) return live.slice(0, max);
  const upcoming = candidates.filter((s) => s.startTs > now).sort((a, b) => a.startTs - b.startTs);
  return [...live, ...upcoming.slice(0, max - live.length)];
}

/**
 * 홈 이벤트 박스. 여러 개면 가로로 넘기고, 4초마다 다음 장으로 간다.
 * 캐시된 페이지에서도 끝난 이벤트가 남지 않게, 서버 시각으로 1분마다 다시 고른다
 */
export function HeroCarousel({
  candidates,
  today: serverToday,
  serverNow,
}: {
  candidates: HeroSlide[];
  today: number;
  /** 페이지를 그린 시각(초). 서버 시각을 받기 전 첫 화면은 이 시각으로 골라 hydration을 맞춘다 */
  serverNow: number;
}) {
  const today = useToday(serverToday);
  const now = useNow() ?? serverNow;
  const slides = pickSlides(candidates, now);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // 둘째 장부터는 첫 화면을 다 받은 뒤에 그림을 넣는다. lazy만으로는 바로 옆 장까지 첫 그림과 함께 받는다
  const [restReady, setRestReady] = useState(false);
  useEffect(() => afterLoad(() => setRestReady(true)), []);
  const indexRef = useRef(0);
  indexRef.current = index;
  // 영상(라이브)이 재생되는 동안에는 자동으로 넘기지 않는다. 넘길 때마다 그림을 다시 그려 영상이 끊긴다
  const video = useVideoPlaying();
  const many = slides.length > 1;
  const slideKey = slides.map((s) => s.id).join(",");

  const go = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  useEffect(() => {
    if (!many || paused || video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) go((indexRef.current + 1) % slides.length);
    }, INTERVAL);
    return () => window.clearInterval(timer);
  }, [many, paused, video, slides.length]);

  // 이벤트가 끝나 장이 바뀌면 첫 장으로 돌아간다
  useEffect(() => {
    track.current?.scrollTo({ left: 0 });
    setIndex(0);
  }, [slideKey]);

  if (slides.length === 0) return null;

  return (
    <section className="home-hero">
      <h2 className="section-title">이벤트</h2>
      <div
        className="hero-carousel"
        aria-roledescription={many ? "carousel" : undefined}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        onTouchStart={() => {
          setPaused(true);
          setRestReady(true);
        }}
        onTouchEnd={() => setPaused(false)}
        onTouchCancel={() => setPaused(false)}
      >
        <div
          ref={track}
          className="hero-track"
          onScroll={(e) => {
            const el = e.currentTarget;
            // 숨겨진 칸(폭 0)에서는 나눌 수 없으니 그대로 둔다
            if (el.clientWidth > 0) setIndex(Math.min(slides.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
          }}
        >
          {slides.map((s, i) => (
            <article
              key={s.id}
              className={`hero${s.banner ? " is-banner" : s.art ? " is-art" : ""}${s.art && s.whole ? " is-whole" : ""}`}
              style={s.background ? { background: s.background } : undefined}
              aria-roledescription={many ? "slide" : undefined}
              aria-label={many ? `${i + 1} / ${slides.length}` : undefined}
            >
              {s.art && (i === 0 || restReady) && (
                <>
                  {/* 좁은 칸에서만 보인다. 일러스트를 자르지 않고 가운데 두면 남는 양옆을 같은 그림을 흐리게 깔아 채운다. 흐려지니 작은 것이면 된다 */}
                  <img className="hero-bg" {...fit(s.art, 128)} alt="" aria-hidden loading="lazy" />
                  <img className="hero-art" {...fit(s.art, s.whole ? 370 : 480)} {...(s.whole ? null : { sizes: ART_SIZES })} alt={s.name} fetchPriority={i === 0 ? "high" : undefined} loading={i === 0 ? undefined : "lazy"} />
                </>
              )}
              {s.banner && (i === 0 || restReady) && (
                <>
                  <img className="hero-bg" {...fit(s.banner, 128)} alt="" aria-hidden loading="lazy" />
                  <img className="hero-banner" {...fit(s.banner, 480)} sizes={BANNER_SIZES} alt={s.name} fetchPriority={i === 0 ? "high" : undefined} loading={i === 0 ? undefined : "lazy"} />
                </>
              )}
              <div className="hero-over">
                <div>
                  <p className="hero-kind">
                    {s.kindName} · {formatMd(s.start)} ~ {formatMd(s.end)} ·{" "}
                    <Live start={s.start} end={s.end} today={today} startTs={s.startTs} endTs={s.endTs} dark />
                  </p>
                  <h3 className="hero-name">{s.name}</h3>
                </div>
              </div>
            </article>
          ))}
        </div>
        {many && (
          <div className="hero-dots">
            {slides.map((s, i) => (
              <button key={s.id} type="button" aria-label={`${s.kindName} 보기`} aria-current={i === index ? "true" : undefined} onClick={() => go(i)} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
