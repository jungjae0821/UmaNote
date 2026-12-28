"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import { formatFull, noonTimestamp, relative, SERVER_GAP_DAYS, showEstimate } from "@/lib/dates";
import type { PoolCard } from "@/lib/gachaPool";
import type { Lane } from "@/lib/gametora";
import { bonusLabel, buildStepOdds, pullStep, STEP_UP_PICKS, type StepBonus } from "@/lib/stepUp";
import { useNow, useToday } from "@/lib/useToday";
import { GachaReveal, useRevealBgmWarm, useRevealFx, type RevealRun } from "./GachaReveal";
import { fit, SIM_BANNER_SIZES } from "@/lib/img";
import { ConfirmReset } from "./ConfirmReset";
import { readStoredJson, writeStoredJson } from "@/lib/storage";
import { formatCount as num } from "@/lib/format";

const STORAGE_KEY = "umanote:stepup:v1";
const RARITY_NAME: Record<Lane, string[]> = { train: ["", "★1", "★2", "★3"], support: ["", "R", "SR", "SSR"] };

export type StepUpBanner = {
  id: number;
  lane: Lane;
  name: string;
  startKr: number;
  endKr: number;
  startJp: number;
  art: string | null;
  laps: number;
  steps: { cost: number; bonus: StepBonus }[];
  url: string;
  topCutoffJp: number;
};

type Record_ = {
  /** 고른 ★3·SSR 카드 ID (최대 10) */
  chosen: number[];
  /** STEP5에서 확정으로 받을 카드 */
  target: number | null;
  /** 끝낸 바퀴 수 */
  lap: number;
  /** 이번 바퀴에서 다음에 뽑을 단계 (0–4) */
  step: number;
  spent: number;
  pulls: number;
  counts: [number, number, number];
  got: Record<string, number>;
  log: { lap: number; step: number; top: string[] }[];
};
const empty = (): Record_ => ({ chosen: [], target: null, lap: 0, step: 0, spent: 0, pulls: 0, counts: [0, 0, 0], got: {}, log: [] });

const n0 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 저장값이 깨졌어도 화면이 죽지 않게 칸마다 다시 맞춘다 */
function toRecord(v: unknown, laps: number, ids: Set<number>, steps: number): Record_ {
  if (!isObj(v)) return empty();
  const chosen = Array.isArray(v.chosen) ? [...new Set(v.chosen.filter((x): x is number => typeof x === "number" && ids.has(x)))].slice(0, STEP_UP_PICKS) : [];
  const c = Array.isArray(v.counts) ? v.counts : [];
  return {
    chosen,
    target: typeof v.target === "number" && chosen.includes(v.target) ? v.target : null,
    lap: Math.min(n0(v.lap), laps),
    // 단계 수는 배너마다 다르다(보통 5단계: 0~4)
    step: Math.min(n0(v.step), Math.max(0, steps - 1)),
    spent: n0(v.spent),
    pulls: n0(v.pulls),
    counts: [n0(c[0]), n0(c[1]), n0(c[2])],
    got: isObj(v.got) ? Object.fromEntries(Object.entries(v.got).filter(([, x]) => n0(x) > 0).map(([k, x]) => [k, n0(x)])) : {},
    log: Array.isArray(v.log)
      ? v.log.flatMap((l) => (isObj(l) ? [{ lap: n0(l.lap), step: n0(l.step), top: Array.isArray(l.top) ? l.top.filter((t): t is string => typeof t === "string") : [] }] : [])).slice(0, 30)
      : [],
  };
}

const loadAll = (): Record<string, unknown> => readStoredJson(STORAGE_KEY, (v) => (isObj(v) ? v : {}), {});
function saveOne(id: number, rec: Record_ | null) {
  const all = loadAll();
  if (rec) all[id] = rec;
  else delete all[id];
  // 저장소를 못 쓰면 이번 방문 동안만 기록이 남는다
  writeStoredJson(STORAGE_KEY, all);
}

export function StepUpSimulator({
  banner,
  candidates,
  mid,
  low,
  excluded,
  today: serverToday,
  topName,
  switcher,
}: {
  banner: StepUpBanner;
  candidates: PoolCard[];
  mid: PoolCard[];
  low: PoolCard[];
  excluded: string[];
  today: number;
  topName: string;
  switcher?: ReactNode;
}) {
  const today = useToday(serverToday);
  const now = useNow();
  const ids = useMemo(() => new Set(candidates.map((c) => c.id)), [candidates]);
  const byId = useMemo(() => new Map(candidates.map((c) => [c.id, c])), [candidates]);
  const [rec, setRec] = useState<Record_>(empty);
  // 기록의 최신값. 화면이 다시 그려지기 전에 연달아 눌러도 예전 기록 위에 덮어쓰지 않게 상태와 따로 들고 있는다
  const recRef = useRef<Record_>(rec);
  const [reveal, setReveal] = useState<RevealRun | null>(null);
  const fx = useRevealFx();
  useRevealBgmWarm(banner.lane);
  const closeReveal = useCallback(() => setReveal(null), []);
  const [query, setQuery] = useState("");
  const names = RARITY_NAME[banner.lane];

  useEffect(() => {
    const loaded = toRecord(loadAll()[banner.id], banner.laps, ids, banner.steps.length);
    recRef.current = loaded;
    setRec(loaded);
  }, [banner.id, banner.laps, banner.steps.length, ids]);

  const update = (fn: (r: Record_) => Record_) => {
    const next = fn(recRef.current);
    recRef.current = next;
    // 저장은 상태 업데이트 함수 밖에서 한 번만 한다
    saveOne(banner.id, next);
    setRec(next);
  };

  const chosenCards = useMemo(() => rec.chosen.flatMap((id) => byId.get(id) ?? []), [rec.chosen, byId]);
  const odds = useMemo(() => buildStepOdds(chosenCards, mid, low), [chosenCards, mid, low]);
  const finished = rec.lap >= banner.laps;
  // 周 도중(STEP1을 뽑은 뒤)에는 게임처럼 고른 카드를 바꿀 수 없다
  const locked = rec.step > 0;
  const ready = rec.chosen.length === STEP_UP_PICKS && rec.target !== null;
  const current = banner.steps[rec.step];

  function toggle(id: number) {
    if (locked || finished) return;
    update((r) => {
      if (r.chosen.includes(id)) return { ...r, chosen: r.chosen.filter((x) => x !== id), target: r.target === id ? null : r.target };
      if (r.chosen.length >= STEP_UP_PICKS) return r;
      return { ...r, chosen: [...r.chosen, id] };
    });
  }

  function pull() {
    if (!ready || finished || mid.length === 0 || low.length === 0) return;
    const latest = recRef.current;
    const target = byId.get(latest.target as number);
    if (!target) return;
    const stepNo = latest.step;
    const lapNo = latest.lap;
    const step = banner.steps[stepNo];
    const cards = pullStep(odds, step.bonus, target);
    update((r) => {
      const counts: Record_["counts"] = [...r.counts];
      const got = { ...r.got };
      for (const c of cards) {
        counts[c.rarity - 1] += 1;
        got[c.id] = (got[c.id] ?? 0) + 1;
      }
      const lastStep = r.step === banner.steps.length - 1;
      return {
        ...r,
        step: lastStep ? 0 : r.step + 1,
        lap: lastStep ? r.lap + 1 : r.lap,
        spent: r.spent + step.cost,
        pulls: r.pulls + cards.length,
        counts,
        got,
        log: [{ lap: lapNo + 1, step: stepNo + 1, top: cards.filter((c) => c.rarity === 3).map((c) => c.name) }, ...r.log].slice(0, 30),
      };
    });
    setReveal({ key: `${lapNo}-${stepNo}`, cards, instant: !fx.shouldPlay(), total: latest.pulls + cards.length, lastFloor: step.bonus === "mid" ? 2 : 3 });
  }

  function reset() {
    saveOne(banner.id, null);
    recRef.current = empty();
    setRec(recRef.current);
  }

  const q = query.trim().toLowerCase();
  const shown = q ? candidates.filter((c) => `${c.name} ${c.title}`.toLowerCase().includes(q)) : candidates;
  const status = relative(banner.startKr, banner.endKr, today, now === null ? undefined : { now, startTs: noonTimestamp(banner.startKr), endTs: noonTimestamp(banner.endKr) - 1 });
  const lapCost = banner.steps.reduce((n, s) => n + s.cost, 0);
  const topRate = rec.pulls > 0 ? `${((rec.counts[2] / rec.pulls) * 100).toFixed(2)}%` : "–";
  const targetGot = rec.target !== null ? rec.got[rec.target] ?? 0 : 0;

  return (
    <div className="sim">
      <section className="sim-banner panel glass">
        {banner.art ? <img {...fit(banner.art, 480)} sizes={SIM_BANNER_SIZES} alt="" /> : <span className="art-fallback sim-fallback" aria-hidden />}
        <div>
          <div className="sim-b-top">
            <span className="sim-b-when">
              <span className="sim-period">
                {formatFull(banner.startKr)} ~ {formatFull(banner.endKr)}
              </span>
              {switcher}
            </span>
            {showEstimate(true, banner.startKr) && <span className="tag">날짜 예상</span>}
            {status.state !== "ended" && <span className={`chip${status.urgent ? " urgent" : ""}`}>{status.text}</span>}
          </div>
          <p className="su-desc">
            {topName} {STEP_UP_PICKS}종을 직접 고르면 그 {STEP_UP_PICKS}종만 {topName}로 나옵니다. 유료 쥬얼 전용, 1인 {banner.laps}바퀴 · 1바퀴 {num(lapCost)}개.
          </p>
        </div>
      </section>

      <section className="panel glass" aria-labelledby="su-steps-title">
        <div className="side-head">
          <h2 id="su-steps-title">단계</h2>
          <p>
            {finished ? (
              <b>모두 뽑음</b>
            ) : (
              <>
                <b>{rec.lap + 1}</b> / {banner.laps}바퀴
              </>
            )}
          </p>
        </div>
        <ol className="su-steps">
          {banner.steps.map((s, i) => (
            <li key={i} className={!finished && i === rec.step ? "now" : !finished && i < rec.step ? "done" : undefined}>
              <b>STEP {i + 1}</b>
              <span>{num(s.cost)}개</span>
              <small>{bonusLabel(s.bonus, banner.lane)}</small>
            </li>
          ))}
        </ol>
        <div className="sim-actions su-actions">
          <button type="button" className="pull-btn ten" onClick={pull} disabled={!ready || finished || mid.length === 0 || low.length === 0}>
            {finished ? "모든 바퀴를 뽑았습니다" : `STEP ${rec.step + 1} 10연차`}
            {!finished && (
              <small>
                유료 쥬얼 {num(current.cost)}개 · 10번째 {bonusLabel(current.bonus, banner.lane)}
              </small>
            )}
          </button>
        </div>
        <div className="sim-ceil-foot">
          {!ready && !finished ? (
            <p className="su-hint">
              아래에서 {topName} {STEP_UP_PICKS}종을 고르고, 그중 STEP 5에서 확정으로 받을 카드를 정하면 뽑을 수 있습니다. ({rec.chosen.length}/{STEP_UP_PICKS})
            </p>
          ) : (
            <span />
          )}
          <button type="button" className="filter-chip" aria-pressed={fx.on} onClick={fx.toggle}>
            뽑기 연출
          </button>
        </div>
      </section>

      <section className="sim-record panel glass" aria-labelledby="su-stat-title">
        <div className="side-head">
          <h2 id="su-stat-title">이 스텝업 기록</h2>
          {(rec.pulls > 0 || rec.chosen.length > 0) && (
            <ConfirmReset message="이 스텝업의 뽑기 기록과 고른 카드를 지울까요?" onConfirm={reset} />
          )}
        </div>
        <dl className="stats">
          <div>
            <dt>총 횟수</dt>
            <dd>{num(rec.pulls)}회</dd>
          </div>
          <div>
            <dt>쓴 유료 쥬얼</dt>
            <dd>{num(rec.spent)}개</dd>
          </div>
          <div>
            <dt>{names[3]}</dt>
            <dd>
              {num(rec.counts[2])} <small>{topRate}</small>
            </dd>
          </div>
          <div>
            <dt>확정 카드 획득</dt>
            <dd>{num(targetGot)}</dd>
          </div>
        </dl>
        {((chosenCards.length > 0 && rec.pulls > 0) || rec.log.length > 0) && (
          <div className="sim-record-body">
          {chosenCards.length > 0 && rec.pulls > 0 && (
            <ul className="sim-pick-got" aria-label="고른 카드별 획득">
              {chosenCards.map((c) => (
                <li key={c.id} className={(rec.got[c.id] ?? 0) === 0 ? "none" : undefined}>
                  <img {...fit(c.art, 32)} alt="" loading="lazy" />
                  <b title={`${c.name} ${c.title}`}>
                    <SupportTypeIcon type={c.supportType} />
                    {c.name}
                  </b>
                  <span>{num(rec.got[c.id] ?? 0)}장</span>
                </li>
              ))}
            </ul>
          )}
          {rec.log.length > 0 && (
            <ol className="sim-log">
              {rec.log.map((l, i) => (
                <li key={i}>
                  <span>
                    {l.lap}바퀴째 STEP {l.step}
                  </span>
                  <b>{l.top.length ? l.top.join(", ") : `${names[3]} 없음`}</b>
                </li>
              ))}
            </ol>
          )}
          </div>
        )}
        <p className="su-note">
        공지에 제공 비율이 없어 일반 가챠와 같은 {names[3]} 3% · {names[2]} 18% · {names[1]} 79%로 계산하고, 같은 등급 안에서는 똑같이 나눴습니다. 천장 포인트는 쌓이지 않습니다.
        </p>
      </section>

      <section className="panel glass" aria-labelledby="su-pick-title">
        <div className="side-head">
          <h2 id="su-pick-title">
            {topName} {STEP_UP_PICKS}종 고르기
          </h2>
          <p>
            <b>{rec.chosen.length}</b> / {STEP_UP_PICKS}
          </p>
        </div>
        {locked && <p className="su-hint">이번 바퀴를 다 뽑을 때까지는 고른 카드를 바꿀 수 없습니다.</p>}
        {chosenCards.length > 0 && (
          <ul className="su-chosen" aria-label="고른 카드">
            {chosenCards.map((c) => (
              <li key={c.id}>
                <img {...fit(c.art, 36)} alt="" loading="lazy" />
                <b title={`${c.name} ${c.title}`}>
                  <SupportTypeIcon type={c.supportType} />
                  {c.name}
                </b>
                <button
                  type="button"
                  className="filter-chip"
                  aria-pressed={rec.target === c.id}
                  disabled={finished}
                  onClick={() => update((r) => ({ ...r, target: c.id }))}
                  title="STEP 5에서 확정으로 받을 카드"
                >
                  {rec.target === c.id ? "확정 카드" : "확정으로"}
                </button>
                {!locked && (
                  <button type="button" className="icon-btn su-remove" onClick={() => toggle(c.id)} aria-label={`${c.name} 빼기`}>
                    <Icon name="close" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <label className="field su-search">
          <span>
            {formatFull(banner.topCutoffJp + SERVER_GAP_DAYS)}까지 가챠로 출시된 {topName} {num(candidates.length)}종
          </span>
          <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름·의상으로 찾기" />
        </label>
        {excluded.length > 0 && <p className="su-hint">공지에서 뺀 카드: {excluded.join(", ")}</p>}
        <ul className="su-cands">
          {shown.map((c) => {
            const on = rec.chosen.includes(c.id);
            return (
              <li key={c.id}>
                <button type="button" aria-pressed={on} disabled={locked || finished || (!on && rec.chosen.length >= STEP_UP_PICKS)} onClick={() => toggle(c.id)} title={`${c.name} ${c.title}`}>
                  <img {...fit(c.art, 128)} alt="" loading="lazy" />
                  <span>
                    <SupportTypeIcon type={c.supportType} />
                    {c.name}
                  </span>
                  <small>{c.title}</small>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="empty">찾는 카드가 없습니다.</li>}
        </ul>
      </section>

      {reveal && <GachaReveal key={reveal.key} run={reveal} lane={banner.lane} names={names} tagOf={(c) => (c.id === rec.target ? "확정 카드" : null)} onClose={closeReveal} retry={finished ? null : { label: `STEP ${rec.step + 1} 뽑기`, onClick: pull }} />}
    </div>
  );
}
