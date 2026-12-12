"use client";

import Link from "next/link";
import { HoverLink } from "./HoverLink";
import { useEffect, useState } from "react";
import { formatMd, formatMdTime, showEstimate } from "@/lib/dates";
import { readSummary, type PlanSummary } from "@/lib/jewels";
import { useNow, useToday } from "@/lib/useToday";
import { useWishlist } from "@/lib/useWishlist";
import { byStart } from "@/lib/wishlist";
import { Icon } from "./Icon";
import { Live } from "./Live";
import { fit } from "@/lib/img";

const n = (v: number) => v.toLocaleString("ko-KR");
const MAX = 5;

/**
 * 홈의 "찜한 픽업". 미래시에서 찜한 픽업을 시작이 빠른 순으로 보여 주고,
 * 사료계산기에서 계산해 둔 픽업이면 그날까지 모이는 쥬얼·뽑기 횟수를 붙인다.
 * 찜 목록은 이 브라우저에만 있어서 저장소를 읽기 전에는 아무것도 그리지 않는다
 */
export function HomeWish({ today: serverToday, serverNow }: { today: number; serverNow: number }) {
  const today = useToday(serverToday);
  const now = useNow() ?? serverNow;
  const { list } = useWishlist();
  const [plans, setPlans] = useState<Map<number, PlanSummary>>(new Map());

  useEffect(() => {
    setPlans(new Map((readSummary()?.plans ?? []).map((p) => [p.id, p])));
  }, []);

  if (list === null) return null;
  const rows = list.filter((w) => w.endTs >= now).sort(byStart);

  return (
    <section className="home-wish">
      <h2 className="section-title">찜한 픽업</h2>
      <div className="panel glass wish-list">
        {rows.length === 0 ? (
          <p className="wish-empty">
            미래시에서 배너의 <Icon name="star" /> 버튼을 누르면 시작일과 그때까지 모이는 쥬얼을 여기서 볼 수 있습니다.
          </p>
        ) : (
          <ul>
            {rows.slice(0, MAX).map((w) => {
              const plan = w.startTs > now ? plans.get(w.id) : undefined;
              return (
                <li key={w.id} className="wish">
                  <HoverLink href={`/futures?banner=${w.id}`} className="wish-main">
                    <span className="wish-faces">
                      {w.faces.slice(0, 2).map((f) => (
                        <img key={f} {...fit(f, 40)} alt="" loading="lazy" />
                      ))}
                    </span>
                    <span className="wish-body">
                      <b>{w.name}</b>
                      <span>
                        <span className={`tag ${w.lane}`}>{w.lane === "train" ? "육성" : "서포트"}</span>
                        {formatMdTime(w.startTs)}
                        {showEstimate(w.estimated, w.start) && " · 날짜 예상"}
                      </span>
                    </span>
                  </HoverLink>
                  <Live start={w.start} end={w.end} today={today} startTs={w.startTs} endTs={w.endTs} />
                  {w.startTs > now && (
                    <p className="wish-calc">
                      {plan ? (
                        <>
                          {formatMd(w.start)}까지 <b>{n(plan.jewels)} 쥬얼</b> · 뽑기 <b>{n(plan.pulls)}회</b>
                        </>
                      ) : (
                        <Link href={`/calculator?add=${w.id}`}>
                          <Icon name="calc" />
                          사료계산기로 계산
                        </Link>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <HoverLink href="/futures" className="more">
          {rows.length > MAX ? `미래시 (찜 ${rows.length - MAX}개 더 있음)` : "미래시"}
          <Icon name="chevronRight" />
        </HoverLink>
      </div>
    </section>
  );
}
