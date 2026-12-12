"use client";

import { HoverLink } from "./HoverLink";
import { formatMd } from "@/lib/dates";
import type { Banner, Card } from "@/lib/gametora";
import { useNow, useToday } from "@/lib/useToday";
import { Live } from "./Live";
import { PickupCard } from "./PickupCard";
import { fit } from "@/lib/img";

export type HomeRace = {
  id: string;
  kindName: string;
  name: string;
  start: number;
  end: number;
  startTs: number;
  endTs: number;
  race?: { ground: string; distance: number; track?: string };
  rivals?: Card[];
};

/** 홈에 띄우는 경기는 최대 4개. 45일보다 뒤에 시작하는 것은 경기 칸에 자리가 남는 큰 화면에서만 보인다 */
const RACE_AHEAD_DAYS = 45;
const RACE_MAX = 4;

/**
 * 홈의 "픽업 가챠 · 경기" 칸. 캐시된 페이지에서도 개최 기간이 끝난 픽업·경기가 남지 않도록
 * 서버 시각으로 1분마다 다시 골라, 끝나면 다음 예정된 것이 저절로 올라온다
 */
export function HomePickups({
  banners,
  races: raceCandidates,
  today: serverToday,
  serverNow,
}: {
  /** 끝나지 않은 일반 픽업 배너 (시작 순) */
  banners: Banner[];
  /** 끝나지 않은 경기 이벤트 (시작 순) */
  races: HomeRace[];
  today: number;
  /** 페이지를 그린 시각(초). 서버 시각을 받기 전 첫 화면은 이 시각으로 골라 hydration을 맞춘다 */
  serverNow: number;
}) {
  const today = useToday(serverToday);
  const now = useNow() ?? serverNow;

  // 픽업은 날짜가 아니라 시작일 12:00에 바뀌므로 시각으로 판정한다
  const liveBanners = banners.filter((b) => b.startTs <= now && now <= b.endTs);
  const liveTrain = liveBanners.filter((b) => b.lane === "train");
  const liveSupport = liveBanners.filter((b) => b.lane === "support");
  const nextOf = (lane: Banner["lane"]) => banners.find((b) => b.lane === lane && b.startTs > now);
  const nextTrain = nextOf("train");
  const nextSupport = nextOf("support");
  const pickupEnd = Math.min(...liveBanners.map((b) => b.end));

  // 카드 칸은 육성 2 + 서포트 2를 기본으로 잡고, 픽업이 더 많은 쪽만 그만큼 칸을 늘린다.
  // 칸 수가 같으면 카드 크기도 같아서 픽업 수가 바뀌어도 화면이 들쭉날쭉하지 않다
  const cardsOf = (list: Banner[]) => list.flatMap((b) => b.pickups.map((p) => ({ ...p, key: `${b.id}-${p.card.id}` })));
  const trainCards = cardsOf(liveTrain);
  const supportCards = cardsOf(liveSupport);
  const BASE_SLOTS = 2;
  const trainCols = Math.max(BASE_SLOTS, trainCards.length);
  const supportCols = Math.max(BASE_SLOTS, supportCards.length);

  // 경기는 날짜 중간(예: 04:59)에 끝나기도 해서 시각으로 판정한다
  const races = raceCandidates.filter((e) => e.endTs >= now).slice(0, RACE_MAX);

  return (
    <section className="home-pickup">
      <h2 className="section-title">{races.length > 0 ? "픽업 가챠 · 경기" : "픽업 가챠"}</h2>
      <div className={`panel glass${races.length > 0 ? " pk-split" : ""}`}>
        <div className="pk-main">
          <div className="panel-head">
            <b>진행 중 픽업</b>
            {liveBanners.length > 0 && <Live start={today} end={pickupEnd} today={today} />}
          </div>
          {liveBanners.length === 0 ? (
            <p className="empty">지금 진행 중인 픽업이 없습니다.</p>
          ) : (
            <div className="ccards" style={{ gridTemplateColumns: `repeat(${trainCols + supportCols}, minmax(0, 1fr))` }}>
              {trainCards.length === 0 && <p className="pk-slot-empty" style={{ gridColumn: `1 / span ${trainCols}` }}>진행 중인 육성 픽업 없음</p>}
              {trainCards.map((p, i) => (
                <div key={p.key} className="pk-slot" style={{ gridColumn: i + 1 }}>
                  <PickupCard card={p.card} rate={p.rate} isNew={p.isNew} />
                </div>
              ))}
              {supportCards.length === 0 && (
                <p className="pk-slot-empty" style={{ gridColumn: `${trainCols + 1} / span ${supportCols}` }}>
                  진행 중인 서포트 픽업 없음
                </p>
              )}
              {supportCards.map((p, i) => (
                <div key={p.key} className="pk-slot" style={{ gridColumn: trainCols + i + 1 }}>
                  <PickupCard card={p.card} rate={p.rate} isNew={p.isNew} />
                </div>
              ))}
            </div>
          )}
          {(nextTrain || nextSupport) && (
            <div className="next-rows">
              {[nextTrain, nextSupport].map(
                (b) =>
                  b && (
                    <HoverLink key={b.id} href={`/futures?banner=${b.id}`} className="next-row">
                      <span className="next-when">
                        다음 {b.lane === "train" ? "육성" : "서포트"} 픽업 · {formatMd(b.start)} 시작
                      </span>
                      <span className="next-faces">
                        {b.pickups.slice(0, 3).map((p) => (
                          <img key={p.card.id} {...fit(p.card.art, 32)} alt="" />
                        ))}
                      </span>
                      <b>{[...new Set(b.pickups.map((p) => p.card.name))].join(", ") || "픽업 정보 없음"}</b>
                      {b.start === today ? <span className="chip">오늘 12:00 시작</span> : <Live start={b.start} end={b.end} today={today} />}
                    </HoverLink>
                  ),
              )}
            </div>
          )}
        </div>

        {races.length > 0 && (
          <div className="pk-races">
            <div className="panel-head">
              <b>경기</b>
            </div>
            {races.map((e) => (
              <HoverLink key={e.id} href={`/events#${e.id}`} className={`race${e.start > today + RACE_AHEAD_DAYS ? " race-far" : ""}`}>
                <div className="race-body">
                  <b className="race-kind">{e.kindName}</b>
                  <p className="race-name">{e.name}</p>
                  <div className="tags-row">
                    <span className="tag">
                      {formatMd(e.start)} ~ {formatMd(e.end)}
                    </span>
                    {e.race && (
                      <span className="tag">
                        {e.race.track ? `${e.race.track} ` : ""}
                        {e.race.ground} {e.race.distance}m
                      </span>
                    )}
                  </div>
                </div>
                {e.rivals && e.rivals.length > 0 && (
                  <span className="race-rivals">
                    {e.rivals.map((c) => (
                      <img key={c.id} {...fit(c.art, 40)} alt={c.name} title={c.name} />
                    ))}
                  </span>
                )}
                <Live start={e.start} end={e.end} today={today} startTs={e.startTs} endTs={e.endTs} />
              </HoverLink>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
