"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import type { PoolCard } from "@/lib/gachaPool";
import type { Lane } from "@/lib/gametora";
import "./reveal.css";

const FX_KEY = "umanote:sim:fx";
/** 카드 공개 타임라인 (초). 문·카드가 한번에 깔린 뒤 첫 장이 열리기까지 잠깐 둔다 */
const FLIP_START = 0.5;
const FLIP_GAP = 0.13;
const FLIP_DUR = 0.45;
/** 육성 게이트가 한 단계(은→금, 금→무지개) 바뀌는 데 쓰는 시간 */
const STAGE = 0.42;

/** 카드마다 문·뒷면 색이 바뀌는 시각(u1, u2)과 열리는 시각(t). 앞 카드의 변화가 끝나야 다음 카드가 움직인다 */
function timeline(cards: PoolCard[]) {
  let cursor = FLIP_START;
  return cards.map((c) => {
    const ups = c.rarity - 1;
    const u1 = cursor;
    const u2 = cursor + STAGE;
    const t = cursor + ups * STAGE;
    cursor = t + FLIP_GAP;
    return { u1, u2, t };
  });
}

/** instant: 연출을 끈 경우. 결과 화면은 띄우되 문·카드를 처음부터 다 열어 둔다. total: 이번 뽑기까지 누적 횟수 */
export type RevealRun = { key: string | number; cards: PoolCard[]; instant?: boolean; total?: number };

/** 뽑기 연출을 켤지. 기본은 켜짐이고, 기기의 '동작 줄이기'가 켜져 있으면 연출하지 않는다 */
export function useRevealFx() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem(FX_KEY) === "0") setOn(false);
    } catch {
      // 저장소를 못 쓰면 기본값 그대로
    }
  }, []);
  const toggle = useCallback(() => {
    setOn((v) => {
      try {
        localStorage.setItem(FX_KEY, v ? "0" : "1");
      } catch {
        // 이번 방문 동안만 유지된다
      }
      return !v;
    });
  }, []);
  const shouldPlay = useCallback(() => on && !window.matchMedia("(prefers-reduced-motion: reduce)").matches, [on]);
  return { on, toggle, shouldPlay };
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
  const [all, setAll] = useState(run.instant ?? false);
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const n = run.cards.length;
  const times = timeline(run.cards);
  const lastFlip = times[n - 1].t + FLIP_DUR;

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
    rootRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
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
                  <img src={card.art} alt="" />
                  {lane === "support" && <img className="gr-frame" src={`/gacha/card-${FRAME[card.rarity]}.webp`} alt="" />}
                  <span className="gr-rarity">{names[card.rarity]}</span>
                  {tag && <span className="gr-tag">{tag}</span>}
                </span>
                {lane === "support" ? (
                  <span className="gr-back" aria-hidden>
                  <span className="gr-bw">
                    <img className="r" src="/gacha/card-r.webp" alt="" />
                    <img className="sr" src="/gacha/card-sr.webp" alt="" />
                    <img className="ssr" src="/gacha/card-ssr.webp" alt="" />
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
      <div className={`gr-actions${done ? " on" : ""}`} onClick={(e) => e.stopPropagation()}>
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

const FRAME = ["", "r", "sr", "ssr"];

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
