"use client";

import Link from "next/link";
import { HoverLink } from "@/components/HoverLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import { pickupLabel, toWish, type ViewBanner } from "@/lib/bannerView";
import { formatFull, formatMdTime, monthOf, monthStart, relative, SERVER_GAP_DAYS, showEstimate } from "@/lib/dates";
import { formatRate } from "@/lib/gachaPool";
import type { Lane } from "@/lib/gametora";
import { bonusLabel, STEP_UP_PICKS } from "@/lib/stepUp";
import "./futures.css";
import { useNow, useToday } from "@/lib/useToday";
import { useWishlist } from "@/lib/useWishlist";
import { readWish, refreshWish, writeWish } from "@/lib/wishlist";
import { readStoredJson, writeStoredJson } from "@/lib/storage";
import { endText } from "@/lib/gachaEnd";
import { fit } from "@/lib/img";

/** 휴대폰 첫 화면에 함께 보이는 배너 수. 화면이 뜨자마자 보이니 먼저 받는다 */
const EAGER_BANNERS = 3;

const KEY = "umanote:futures:v1";
/** lanes가 비어 있으면 전부 보여 준다. 칩을 누르면 그 종류만 보이도록 좁힌다 */
type Prefs = { lanes: Lane[] };
const DEFAULT_PREFS: Prefs = { lanes: [] };
const ALL_LANES: Lane[] = ["train", "support"];

function parsePrefs(raw: unknown): Prefs {
  const v = raw as Partial<Prefs> | null;
  if (!v) return DEFAULT_PREFS;
  const lanes = [...new Set((v.lanes ?? []).filter((l): l is Lane => l === "train" || l === "support"))];
  // 예전 저장값은 둘 다 켜진 상태가 "전체"였다
  return { lanes: lanes.length === ALL_LANES.length ? [] : lanes };
}

const readPrefs = () => readStoredJson(KEY, parsePrefs, DEFAULT_PREFS);

/** 사료계산기 목표로 고를 수 있는 배너 (app/calculator/page.tsx의 targets와 같은 조건) */
function calculable(b: ViewBanner, today: number): boolean {
  return !b.paidOnly && !b.stepUp && b.start > today && b.start <= today + SERVER_GAP_DAYS && (b.pickups.length > 0 || b.pickupNames.length > 0 || b.selectPickup);
}

/** 배너 이미지가 아직 없을 때 픽업 일러스트를 나란히 */
function ArtFallback({ b, className }: { b: ViewBanner; className?: string }) {
  return (
    <span className={`art-fallback ${className ?? ""}`} aria-hidden>
      {b.pickups.slice(0, 4).map((p) => (
        <img key={p.id} {...fit(p.art, 96)} alt="" loading="lazy" />
      ))}
    </span>
  );
}

/** 셀렉트 스텝업 단계표 (일본 공지 기준) */
function StepUpDetail({ b }: { b: ViewBanner }) {
  const s = b.stepUp!;
  const total = s.steps.reduce((n, x) => n + x.cost, 0);
  const top = b.lane === "train" ? "★3" : "SSR";
  return (
    <div className="fd-stepup">
      <p>
        {top} {STEP_UP_PICKS}종을 직접 골라 그 {STEP_UP_PICKS}종만 {top}로 나오게 하는 유료 쥬얼 전용 가챠입니다. 1인 {s.laps}바퀴까지, 1바퀴는 10연 5번(유료 쥬얼{" "}
        {total.toLocaleString("ko-KR")}개)입니다. 고를 수 있는 범위는 {formatFull(s.topCutoffJp + SERVER_GAP_DAYS)}까지 가챠로 출시된 {top}입니다.
      </p>
      <table className="fd-steps">
        <thead>
          <tr>
            <th scope="col">단계</th>
            <th scope="col">유료 쥬얼</th>
            <th scope="col">10번째 칸</th>
          </tr>
        </thead>
        <tbody>
          {s.steps.map((x, i) => (
            <tr key={i}>
              <th scope="row">STEP {i + 1}</th>
              <td>{x.cost.toLocaleString("ko-KR")}</td>
              <td>{bonusLabel(x.bonus, b.lane)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fd-stepup-note">
        한국서버 개최는 아직 확인되지 않아 일본 날짜에 476일을 더한 예상일입니다. 천장 포인트는 쌓이지 않습니다.
      </p>
    </div>
  );
}

export function FuturesView({
  banners,
  today: serverToday,
  serverNow,
  initialBanner,
}: {
  banners: ViewBanner[];
  today: number;
  /** 페이지를 그린 시각(초). 서버 시각을 받기 전 첫 화면은 이 시각으로 판정해 hydration을 맞춘다 */
  serverNow: number;
  initialBanner: number | null;
}) {
  const today = useToday(serverToday);
  const initial = banners.find((b) => b.id === initialBanner) ?? null;
  const [month, setMonth] = useState(() => monthOf(initial ? initial.start : today));
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [selected, setSelected] = useState<ViewBanner | null>(initial);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => setPrefs(readPrefs()), []);

  const wish = useWishlist();
  // 이미 시작한 픽업은 찜해도 곧바로 빠지므로 찜 버튼을 내지 않는다
  const now = useNow();
  const wishable = (b: ViewBanner) => wish.list !== null && now !== null && b.startTs > now;
  // 찜할 때 저장한 날짜·이름이 그 뒤 바뀌었으면(예상일 확정 등) 최신 일정으로 고쳐 둔다
  useEffect(() => {
    const saved = readWish();
    if (saved.length === 0) return;
    const ids = new Set(saved.map((w) => w.id));
    const next = refreshWish(saved, banners.filter((b) => ids.has(b.id)).map(toWish));
    if (next !== saved) writeWish(next);
  }, [banners]);
  const save = (p: Prefs) => {
    setPrefs(p);
    // 저장소를 못 쓰면 이번 방문 동안만 기억한다
    writeStoredJson(KEY, p);
  };

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (selected && !d.open) d.showModal();
    if (!selected && d.open) d.close();
  }, [selected]);

  const first = monthStart(month.y, month.m);
  const last = monthStart(month.y, month.m + 1) - 1;
  const visible = useMemo(() => banners.filter((b) => prefs.lanes.length === 0 || prefs.lanes.includes(b.lane)), [banners, prefs.lanes]);
  // 진행 중 → 예정 → 종료 순, 같은 상태 안에서는 시작일 순
  // 픽업은 시작일·종료일 정오에 바뀌므로 시각으로 판정한다. 첫 화면을 날짜로만 판정하면 시작하는 날 오전에 "10일 남음"이 떴다가 "오늘 시작"으로 바뀐다
  const statusOf = (b: ViewBanner) => relative(b.start, b.end, today, { now: now ?? serverNow, startTs: b.startTs, endTs: b.endTs });
  const STATE_RANK = { live: 0, soon: 1, ended: 2 };
  const stateRank = (b: ViewBanner) => STATE_RANK[statusOf(b).state];
  const inMonth = visible
    .filter((b) => b.start <= last && b.end >= first)
    .sort((a, b) => stateRank(a) - stateRank(b) || a.start - b.start || a.id - b.id);

  const move = (delta: number) => setMonth(({ y, m }) => monthOf(monthStart(y, m + delta)));
  const toggleLane = (lane: Lane) => {
    const has = prefs.lanes.includes(lane);
    const lanes = has ? prefs.lanes.filter((l) => l !== lane) : [...prefs.lanes, lane];
    save({ ...prefs, lanes: lanes.length === ALL_LANES.length ? [] : lanes });
  };
  const isThisMonth = monthOf(today).y === month.y && monthOf(today).m === month.m;

  return (
    <div className="futures">
      <div className="fut-bar">
        <div className="month-nav">
          <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label="이전 달">
            <Icon name="chevronLeft" />
          </button>
          <h2 aria-live="polite">
            {month.y}년 {month.m}월
          </h2>
          <button type="button" className="icon-btn" onClick={() => move(1)} aria-label="다음 달">
            <Icon name="chevronRight" />
          </button>
          <button type="button" className="btn" onClick={() => setMonth(monthOf(today))} disabled={isThisMonth}>
            오늘
          </button>
        </div>
        <div className="fut-filters">
          <div className="chips" role="group" aria-label="가챠 종류">
            <button type="button" className="filter-chip" aria-pressed={prefs.lanes.includes("train")} onClick={() => toggleLane("train")}>
              육성 우마무스메
            </button>
            <button type="button" className="filter-chip" aria-pressed={prefs.lanes.includes("support")} onClick={() => toggleLane("support")}>
              서포트 카드
            </button>
          </div>
        </div>
      </div>

      <div className="fut-list">
        {inMonth.length === 0 && <p className="empty glass panel">이 달에는 고른 종류의 픽업이 없습니다.</p>}
        {inMonth.map((b, i) => {
          const r = statusOf(b);
          const wished = wish.has(b.id);
          return (
            <div key={b.id} className="fut-row">
              <button type="button" className="fut-item glass" onClick={() => setSelected(b)}>
                {b.art ? <img className="fut-art" {...fit(b.art, 300)} alt="" loading={i < EAGER_BANNERS ? undefined : "lazy"} fetchPriority={i < EAGER_BANNERS ? "high" : undefined} /> : <ArtFallback b={b} className="fut-art" />}
                <div className="fut-body">
                  <div className="fut-top">
                    <span className={`tag ${b.lane}`}>{b.lane === "train" ? "육성" : "서포트"}</span>
                    {b.stepUp && <span className="tag fut-stepup">스텝업</span>}
                    {b.paidOnly && <span className="tag">유료 쥬얼 전용</span>}
                    {b.selectPickup && <span className="tag">셀렉트 픽업</span>}
                    {b.star3Up && <span className="tag">★3 확률 업</span>}
                    {b.freePulls > 0 && <span className="tag">무료 {b.freePulls}회</span>}
                    {showEstimate(b.estimated, b.start) && <span className="tag">날짜 예상</span>}
                    <span className={`chip${r.urgent ? " urgent" : ""}`}>{r.text}</span>
                  </div>
                  <b className="fut-name">{pickupLabel(b)}</b>
                  <span className="fut-period">
                    {formatMdTime(b.startTs)} ~ {endText(b.endUndecided, formatMdTime(b.endTs))}
                  </span>
                  <span className="fut-faces">
                    {b.pickups.slice(0, 6).map((p) => (
                      <img key={p.id} {...fit(p.art, 40)} alt="" loading="lazy" />
                    ))}
                  </span>
                </div>
              </button>
              {wishable(b) && (
                <button type="button" className="wish-btn" aria-pressed={wished} aria-label={`${pickupLabel(b, 1)} ${wished ? "찜 해제" : "찜하기"}`} onClick={() => wish.toggle(toWish(b))}>
                  <Icon name="star" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        className="fut-dialog glass"
        onClose={() => setSelected(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setSelected(null);
        }}
        aria-label="배너 상세"
      >
        {selected && (
          <>
            <div className="fd-art">
              {selected.art ? <img {...fit(selected.art, 560)} alt="" /> : <ArtFallback b={selected} />}
              <button type="button" className="icon-btn fd-close" onClick={() => setSelected(null)} aria-label="닫기">
                <Icon name="close" />
              </button>
            </div>
            <div className="fd-body">
              <div className="fut-top">
                <span className={`tag ${selected.lane}`}>{selected.lane === "train" ? "육성 우마무스메" : "서포트 카드"}</span>
                {selected.stepUp && <span className="tag fut-stepup">스텝업</span>}
                {selected.paidOnly && <span className="tag">유료 쥬얼 전용</span>}
                {selected.selectPickup && <span className="tag">셀렉트 픽업</span>}
                {selected.star3Up && <span className="tag">★3 확률 업</span>}
                {selected.freePulls > 0 && <span className="tag">무료 {selected.freePulls}회</span>}
                {showEstimate(selected.estimated, selected.start) && <span className="tag">날짜 예상</span>}
              </div>
              <p className="fd-period">
                {formatMdTime(selected.startTs)} ~ {endText(selected.endUndecided, formatMdTime(selected.endTs))} · {statusOf(selected).text}
              </p>
              {selected.noticeFix && (
                <p className="fd-notice-fix">
                  한국 공식 카페 스케줄 공지에 맞춰 고친 일정입니다. 원래 일정 {formatMdTime(selected.noticeFix.prevStartTs)} ~{" "}
                  {formatMdTime(selected.noticeFix.prevEndTs)} ·{" "}
                  <a href={selected.noticeFix.url} target="_blank" rel="noopener noreferrer">
                    공지 보기
                  </a>
                </p>
              )}
              {selected.stepUp ? (
                <StepUpDetail b={selected} />
              ) : (
              <ul className="fd-picks">
                {selected.pickups.map((p) => (
                  <li key={p.id}>
                    <HoverLink href={`/characters/${p.lane === "train" ? "t" : "s"}${p.id}`}>
                      <img {...fit(p.art, 48)} alt="" loading="lazy" />
                      <span>
                        <small>{p.title}</small>
                        <b>
                          <SupportTypeIcon type={p.supportType} />
                          {p.name}
                        </b>
                      </span>
                      <span className="fd-rate">
                        {p.isNew && <span className="tag">신규</span>}
                        {p.rate > 0 && <span className="tag">{formatRate(p.rate)}</span>}
                      </span>
                    </HoverLink>
                  </li>
                ))}
                {selected.pickupNames.map((p) => (
                  <li key={p.href}>
                    <HoverLink href={p.href}>
                      {p.art ? (
                        <img {...fit(p.art, 48)} alt="" loading="lazy" className="fd-pick-old" />
                      ) : (
                        <span className="fd-pick-blank" aria-hidden="true">
                          {p.lane === "train" ? "★".repeat(p.rarity) : ["", "R", "SR", "SSR"][p.rarity]}
                        </span>
                      )}
                      <span>
                        <small>{p.title}</small>
                        <b>{p.name}</b>
                      </span>
                      <span className="fd-rate">
                        {p.isNew && <span className="tag">신규</span>}
                        <span className="tag">정보 준비 중</span>
                      </span>
                    </HoverLink>
                  </li>
                ))}
                {selected.pickups.length === 0 && selected.pickupNames.length === 0 && (
                  <li className="empty">{selected.selectPickup ? "픽업할 카드를 직접 고르는 배너라 정해진 픽업이 없습니다." : "픽업 대상 정보가 없습니다."}</li>
                )}
              </ul>
              )}
              <div className="fd-actions">
                {wishable(selected) && (
                  <button type="button" className="btn fd-wish" aria-pressed={wish.has(selected.id)} onClick={() => wish.toggle(toWish(selected))}>
                    <Icon name="star" />
                    {wish.has(selected.id) ? "찜한 픽업" : "찜하기"}
                  </button>
                )}
                {calculable(selected, today) && (
                  <Link href={`/calculator?add=${selected.id}`} className="btn">
                    <Icon name="calc" />
                    사료계산기로 계산
                  </Link>
                )}
              </div>
              {selected.stepUp && (
                <Link href={`/simulator?lane=stepup&banner=${selected.id}`} className="btn primary fd-sim">
                  <Icon name="cards" />이 스텝업으로 뽑기 시뮬레이션
                </Link>
              )}
              {selected.simulatable && (
                <Link href={`/simulator?lane=${selected.lane}&banner=${selected.id}`} className="btn primary fd-sim">
                  <Icon name="cards" />이 배너로 뽑기 시뮬레이션
                </Link>
              )}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
