"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import type { PoolCard } from "@/lib/gachaPool";
import type { Lane } from "@/lib/gametora";
import { useBgmOverride, useBgmWarm } from "@/lib/bgm";
import { BGM } from "@/lib/bgmTracks";
import "./reveal.css";
import { fit } from "@/lib/img";
import { readStored, writeStored } from "@/lib/storage";

const FX_KEY = "umanote:sim:fx";
/** 카드 공개 타임라인 (초). 문·카드가 한번에 깔린 뒤 첫 장이 열리기까지 잠깐 둔다 */
const FLIP_START = 0.5;
const FLIP_GAP = 0.13;
const FLIP_DUR = 0.45;
/** 육성 게이트가 한 단계(은→금, 금→무지개) 바뀌는 데 쓰는 시간 */
const STAGE = 0.42;

/** 이미 지난 단계: 지연을 크게 음수로 주면 해당 애니메이션이 끝난 상태(그 색으로 깔린 상태)로 시작한다 */
const PRESET = -10;

/**
 * 처음 깔리는 등급. 실제 게임처럼 높은 등급은 장판부터 금색·무지개로 깔려 있기도 하다.
 * 연출 비율은 공개된 값이 없어 임의로 정했다 (결과 등급에는 영향 없음).
 * floor: 확정 칸은 확정 등급부터 깐다 (10연차 10번째 칸은 ★2·SR 이상이라 금색·SR부터)
 */
function startTier(rarity: number, floor = 1) {
  const r = Math.random();
  const tier = rarity === 3 ? (r < 0.3 ? 3 : r < 0.6 ? 2 : 1) : rarity === 2 ? (r < 0.5 ? 2 : 1) : 1;
  return Math.min(rarity, Math.max(tier, floor));
}

/** 카드마다 문·뒷면 색이 바뀌는 시각(u1: 은→금, u2: 금→무지개)과 열리는 시각(t). 앞 카드의 변화가 끝나야 다음 카드가 움직인다 */
function timeline(cards: PoolCard[], lastFloor = 2) {
  let cursor = FLIP_START;
  return cards.map((c, i) => {
    const start = startTier(c.rarity, cards.length === 10 && i === 9 ? lastFloor : 1);
    const u1 = start >= 2 ? PRESET : cursor;
    const u2 = start >= 3 ? PRESET : start === 2 ? cursor : cursor + STAGE;
    const t = cursor + (c.rarity - start) * STAGE;
    cursor = t + FLIP_GAP;
    return { u1, u2, t };
  });
}

/**
 * instant: 연출을 끈 경우. 결과 화면은 띄우되 문·카드를 처음부터 다 열어 둔다. total: 이번 뽑기까지 누적 횟수.
 * lastFloor: 10연차 10번째 칸의 확정 등급 (기본 2, 스텝업 ★3·SSR 확정 단계는 3)
 */
export type RevealRun = { key: string | number; cards: PoolCard[]; instant?: boolean; total?: number; lastFloor?: number };

/** 뽑기 연출을 켤지. 기본은 켜짐이고, 기기의 '동작 줄이기'가 켜져 있으면 연출하지 않는다 */
export function useRevealFx() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    // 저장소를 못 쓰면 기본값 그대로
    if (readStored(FX_KEY) === "0") setOn(false);
  }, []);
  const toggle = useCallback(() => {
    // 저장은 상태 업데이트 함수 바깥에서 한 번만 한다(엄격 모드에서 업데이트 함수는 두 번 불릴 수 있다).
    // 저장소를 못 쓰면 이번 방문 동안만 유지된다
    const next = !on;
    writeStored(FX_KEY, next ? "1" : "0");
    setOn(next);
  }, [on]);
  const shouldPlay = useCallback(() => on && !window.matchMedia("(prefers-reduced-motion: reduce)").matches, [on]);
  return { on, toggle, shouldPlay };
}

const revealTrack = (lane: Lane) => (lane === "train" ? BGM.gachaTrain : BGM.gachaSupport);

/** 뽑기 화면에 들어오면 결과 화면 곡을 미리 디코드해 두어 뽑자마자 음악이 나오게 한다 */
export function useRevealBgmWarm(lane: Lane) {
  useBgmWarm(revealTrack(lane));
}

export function GachaReveal({
  run,
  lane,
  names,
  tagOf,
  onClose,
  retry,
}: {
  run: RevealRun;
  lane: Lane;
  names: string[];
  tagOf: (card: PoolCard) => string | null;
  onClose: () => void;
  /** 결과 화면에서 바로 한 번 더 뽑기. 더 뽑을 수 없으면 null */
  retry: { label: string; onClick: () => void } | null;
}) {
  // 뽑기 결과 화면이 떠 있는 동안은 육성·서포트 전용 곡을 튼다
  useBgmOverride(revealTrack(lane));
  const [all, setAll] = useState(run.instant ?? false);
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const n = run.cards.length;
  // 시작 등급은 무작위라 결과 화면이 떠 있는 동안 한 번만 정한다
  const [times] = useState(() => timeline(run.cards, run.lastFloor));
  const lastFlip = n > 0 ? times[n - 1].t + FLIP_DUR : 0;

  useEffect(() => {
    if (done) return;
    if (all) {
      setDone(true);
      return;
    }
    const t = window.setTimeout(() => setDone(true), lastFlip * 1000);
    return () => window.clearTimeout(t);
  }, [all, done, lastFlip]);

  useEffect(() => {
    // 닫히면 뽑기 버튼 등 열기 전에 있던 곳으로 포커스를 돌려준다
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rootRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "Tab") trapFocus(e, rootRef.current);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [onClose]);

  // 누르면 남은 카드를 한 번에 공개하고, 다 공개된 뒤에 누르면 닫는다
  function advance() {
    if (!done) setAll(true);
    else onClose();
  }

  // 부모 레이아웃의 쌓임 맥락에 갇히지 않도록 body 바로 아래에 띄운다
  return createPortal(
    <div
      ref={rootRef}
      className={`gr ${lane}${all ? " all" : ""}${n === 1 ? " single" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="뽑기 결과"
      tabIndex={-1}
      onClick={advance}
    >
      {run.total != null && <p className="gr-count">{run.total.toLocaleString("ko-KR")}뽑째</p>}
      <ol className="gr-cards">
        {run.cards.map((card, i) => {
          const tag = tagOf(card);
          return (
            <li key={i} className={`gr-card r${card.rarity}`} style={{ "--t": `${times[i].t}s`, "--u1": `${times[i].u1}s`, "--u2": `${times[i].u2}s` } as CSSProperties}>
              <span className="gr-flip">
                <span className="gr-face">
                  <img {...fit(card.art, 300)} sizes={n === 1 ? "300px" : "180px"} alt="" />
                  <i className="gr-border" aria-hidden />
                  <span className="gr-rarity">{names[card.rarity]}</span>
                  {tag && <span className="gr-tag">{tag}</span>}
                </span>
                {lane === "support" ? (
                  <span className="gr-back" aria-hidden>
                  <span className="gr-bw">
                    <i className="r" />
                    <i className="sr" />
                    <i className="ssr" />
                  </span>
                </span>
                ) : (
                  <span className="gr-mini" aria-hidden>
                    <GateDoors />
                  </span>
                )}
              </span>
              <b title={`${card.name} ${card.title}`}>
                <SupportTypeIcon type={card.supportType} />
                {card.name}
              </b>
            </li>
          );
        })}
      </ol>
      {/* 공개가 끝나기 전에는 보이지 않으므로 키보드로도 누를 수 없게 한다 */}
      <div className={`gr-actions${done ? " on" : ""}`} inert={!done} onClick={(e) => e.stopPropagation()}>
        <button type="button" className={`btn${retry ? "" : " primary"}`} onClick={onClose}>
          확인
        </button>
        {retry && (
          <button type="button" className="btn primary" onClick={retry.onClick}>
            {retry.label}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Tab이 결과 화면 밖(뒤의 페이지)으로 나가지 않게 안쪽 버튼끼리 돈다 */
function trapFocus(e: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const items = [...root.querySelectorAll<HTMLElement>("button, [href], [tabindex]:not([tabindex='-1'])")].filter((el) => !el.closest("[inert]"));
  if (items.length === 0) {
    e.preventDefault();
    root.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !root.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

/** 게임 게이트 문 한 쌍. 은색 문 위에 금색·무지개 문을 겹쳐 두고, 등급에 따라 CSS가 위층을 드러낸다 */
function GateDoors() {
  return (
    <>
      {(["l", "r"] as const).map((side) => (
        <span key={side} className={`gr-door ${side}`}>
          <i className="silver" />
          <i className="gold" />
          <i className="rainbow" />
        </span>
      ))}
    </>
  );
}
