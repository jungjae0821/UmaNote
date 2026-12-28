"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SupportTypeIcon } from "@/components/SupportTypeIcon";
import type { ViewBanner } from "@/lib/bannerView";
import { formatMdTime, relative } from "@/lib/dates";
import { buildOdds, draw } from "@/lib/gachaDraw";
import { formatRate, type PoolCard } from "@/lib/gachaPool";
import type { Lane } from "@/lib/gametora";
import { useNow, useToday } from "@/lib/useToday";
import { GachaReveal, useRevealBgmWarm, useRevealFx, type RevealRun } from "./GachaReveal";
import { endText } from "@/lib/gachaEnd";
import { fit, SIM_BANNER_SIZES } from "@/lib/img";
import { ConfirmReset } from "./ConfirmReset";
import { readStoredJson, writeStoredJson } from "@/lib/storage";
import { formatCount as num } from "@/lib/format";

const STORAGE_KEY = "umanote:sim:v2";
const JEWELS_PER_PULL = 150;
const CEILING = 200;
const RARITY_NAME: Record<Lane, string[]> = { train: ["", "★1", "★2", "★3"], support: ["", "R", "SR", "SSR"] };

type BannerRecord = {
  lane: Lane;
  pulls: number;
  /** 천장 포인트. 교환하면 200씩 줄어든다 */
  points: number;
  /** 뽑아서 나온 레어도별 수 [★1, ★2, ★3] */
  counts: [number, number, number];
  /** 카드 ID → 뽑아서 나온 수 */
  got: Record<string, number>;
  /** 카드 ID → 천장으로 교환한 수 */
  exchanged: Record<string, number>;
  /** 최근 뽑기 기록 (최신이 앞) */
  log: { round: number; times: number; top: string[] }[];
};
type Store = Record<string, BannerRecord>;

const emptyRecord = (lane: Lane): BannerRecord => ({ lane, pulls: 0, points: 0, counts: [0, 0, 0], got: {}, exchanged: {}, log: [] });

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const countMap = (v: unknown): Record<string, number> =>
  isObject(v) ? Object.fromEntries(Object.entries(v).flatMap(([k, n]) => (count(n) > 0 ? [[k, count(n)]] : []))) : {};

/** 저장된 기록이 깨졌거나 예전 모양이어도 화면이 죽지 않도록 칸마다 다시 맞춘다 */
function toRecord(v: unknown): BannerRecord | null {
  if (!isObject(v) || (v.lane !== "train" && v.lane !== "support")) return null;
  const c = Array.isArray(v.counts) ? v.counts : [];
  const log = Array.isArray(v.log)
    ? v.log.flatMap((l) =>
        isObject(l) && count(l.round) > 0 && (l.times === 1 || l.times === 10)
          ? [{ round: count(l.round), times: l.times, top: Array.isArray(l.top) ? l.top.filter((t): t is string => typeof t === "string") : [] }]
          : [],
      )
    : [];
  return {
    lane: v.lane,
    pulls: count(v.pulls),
    points: count(v.points),
    counts: [count(c[0]), count(c[1]), count(c[2])],
    got: countMap(v.got),
    exchanged: countMap(v.exchanged),
    log: log.filter((l, i) => log.findIndex((x) => x.round === l.round) === i).slice(0, 30),
  };
}

/** 서포트 카드 돌파 단계. 첫 장은 0돌, 한 장 더 얻을 때마다 보석이 하나씩 차서 5장이면 풀돌 */
function LimitBreak({ total }: { total: number }) {
  const lb = Math.min(total - 1, 4);
  const extra = total - 5;
  return (
    <i className="lb" role="img" aria-label={`${lb}돌${extra > 0 ? `, 여분 ${extra}장` : ""}`}>
      {[0, 1, 2, 3].map((i) => (
        <img key={i} src={i < lb ? "/gacha/lb-full.png" : "/gacha/lb-empty.png"} alt="" />
      ))}
      {extra > 0 && <small>+{extra}</small>}
    </i>
  );
}

function parseStore(v: unknown): Store {
  if (!isObject(v)) return {};
  return Object.fromEntries(Object.entries(v).flatMap(([id, r]) => {
    const rec = toRecord(r);
    return rec ? [[id, rec]] : [];
  }));
}
const load = (): Store => readStoredJson(STORAGE_KEY, parseStore, {});
// 저장소를 못 쓰면 이번 방문 동안만 기록이 남는다
const persist = (store: Store) => writeStoredJson(STORAGE_KEY, store);

export function Simulator({ lane, banner, pool, today: serverToday, switcher }: { lane: Lane; banner: ViewBanner; pool: PoolCard[]; today: number; switcher?: ReactNode }) {
  const today = useToday(serverToday);
  const now = useNow();
  const [store, setStore] = useState<Store>({});
  // 기록의 최신값. 화면이 다시 그려지기 전에 연달아 눌러도 예전 기록 위에 덮어쓰지 않게 상태와 따로 들고 있는다
  const storeRef = useRef<Store>({});
  const roundRef = useRef(0);
  const commit = (next: Store) => {
    storeRef.current = next;
    // 저장은 상태 업데이트 함수 밖에서 한 번만 한다
    persist(next);
    setStore(next);
  };
  const [reveal, setReveal] = useState<RevealRun | null>(null);
  const fx = useRevealFx();
  useRevealBgmWarm(lane);
  const closeReveal = useCallback(() => setReveal(null), []);
  useEffect(() => {
    const loaded = load();
    storeRef.current = loaded;
    setStore(loaded);
  }, []);

  const rec = store[banner.id] ?? emptyRecord(lane);
  const names = RARITY_NAME[lane];
  const pickups = useMemo(() => pool.filter((c) => c.pickup), [pool]);
  const { normal, last } = useMemo(() => buildOdds(pool), [pool]);

  function update(fn: (r: BannerRecord) => BannerRecord) {
    const prev = storeRef.current;
    commit({ ...prev, [banner.id]: fn(prev[banner.id] ?? emptyRecord(lane)) });
  }

  function pull(times: 1 | 10) {
    if (pool.length === 0) return;
    const cards = Array.from({ length: times }, (_, i) => draw(times === 10 && i === 9 ? last : normal));
    const nextRound = ++roundRef.current;
    const before = (storeRef.current[banner.id] ?? emptyRecord(lane)).pulls;
    update((r) => {
      const counts: BannerRecord["counts"] = [...r.counts];
      const got = { ...r.got };
      for (const c of cards) {
        counts[c.rarity - 1] += 1;
        got[c.id] = (got[c.id] ?? 0) + 1;
      }
      const top = cards.filter((c) => c.rarity === 3).map((c) => c.name);
      const log = [{ round: r.log.length ? r.log[0].round + 1 : 1, times, top }, ...r.log].slice(0, 30);
      return { ...r, pulls: r.pulls + times, points: r.points + times, counts, got, log };
    });
    setReveal({ key: nextRound, cards, instant: !fx.shouldPlay(), total: before + times });
  }

  function exchange(card: PoolCard) {
    update((r) => (r.points < CEILING ? r : { ...r, points: r.points - CEILING, exchanged: { ...r.exchanged, [card.id]: (r.exchanged[card.id] ?? 0) + 1 } }));
  }

  function reset() {
    const next = { ...storeRef.current };
    delete next[banner.id];
    commit(next);
  }

  const pickupGot = pickups.reduce((n, c) => n + (rec.got[c.id] ?? 0), 0);
  const topRate = rec.pulls > 0 ? `${((rec.counts[2] / rec.pulls) * 100).toFixed(2)}%` : "–";
  const filled = Math.min(rec.points, CEILING) / CEILING;
  const ready = rec.points >= CEILING && pickups.length > 0;
  const status = relative(banner.start, banner.end, today, now === null ? undefined : { now, startTs: banner.startTs, endTs: banner.endTs });

  return (
    <div className="sim">
      <section className="sim-banner panel glass">
        {banner.art ? <img {...fit(banner.art, 480)} sizes={SIM_BANNER_SIZES} alt="" /> : <span className="art-fallback sim-fallback" aria-hidden>{pickups.slice(0, 4).map((c) => <img key={c.id} {...fit(c.art, 96)} alt="" />)}</span>}
        <div>
          <div className="sim-b-top">
            <span className="sim-b-when">
              <span className="sim-period">
                {formatMdTime(banner.startTs)} ~ {endText(banner.endUndecided, formatMdTime(banner.endTs))}
              </span>
              {switcher}
            </span>
            {status.state !== "ended" && <span className={`chip${status.urgent ? " urgent" : ""}`}>{status.text}</span>}
          </div>
          <ul className="sim-picks">
            {pickups.map((c) => (
              <li key={c.id}>
                <img {...fit(c.art, 40)} alt="" loading="lazy" />
                <span>
                  <small>{c.title}</small>
                  <b>
                    <SupportTypeIcon type={c.supportType} />
                    {c.name}
                  </b>
                </span>
                <span className="tag">{formatRate(c.weight)}</span>
              </li>
            ))}
            {pickups.length === 0 && <li className="sim-none">픽업 대상이 없는 배너입니다.</li>}
          </ul>
        </div>
      </section>

      <section className="sim-pull panel glass" aria-label="뽑기">
        <div className="sim-actions">
          <button type="button" className="pull-btn" onClick={() => pull(1)} disabled={pool.length === 0}>
            단차
            <small>{num(JEWELS_PER_PULL)} 쥬얼</small>
          </button>
          <button type="button" className="pull-btn ten" onClick={() => pull(10)} disabled={pool.length === 0}>
            10연차
            <small>
              {num(JEWELS_PER_PULL * 10)} 쥬얼 · 10번째 {names[2]} 이상
            </small>
          </button>
        </div>
        {pool.length === 0 && <p className="empty">이 배너의 카드 목록을 불러오지 못해 뽑을 수 없습니다.</p>}
        <div className="sim-ceil" role="group" aria-labelledby="ceil-title">
          <div className="side-head">
            <h2 id="ceil-title">천장</h2>
            <p>
              <b>{num(rec.points)}</b> / {CEILING} 포인트
            </p>
          </div>
          <div className="ceil-track" role="progressbar" aria-valuemin={0} aria-valuemax={CEILING} aria-valuenow={Math.min(rec.points, CEILING)} aria-label="천장 포인트">
            <span style={{ width: `${filled * 100}%` }} />
          </div>
          <div className="sim-ceil-foot">
            {ready ? (
              <div className="ceil-swap">
                {pickups.map((c) => (
                  <button key={c.id} type="button" className="btn primary" onClick={() => exchange(c)}>
                    <SupportTypeIcon type={c.supportType} />
                    {c.name} 교환
                  </button>
                ))}
              </div>
            ) : (
              <p className="ceil-left">{pickups.length === 0 ? "픽업이 없어 교환할 수 없는 배너입니다." : `교환까지 ${num(CEILING - rec.points)}회`}</p>
            )}
            <button type="button" className="filter-chip" aria-pressed={fx.on} onClick={fx.toggle}>
              뽑기 연출
            </button>
          </div>
        </div>
      </section>

      <section className="sim-record panel glass" aria-labelledby="stat-title">
        <div className="side-head">
          <h2 id="stat-title">이 배너 기록</h2>
          {rec.pulls > 0 && (
            <ConfirmReset message="이 배너의 뽑기 기록과 천장 포인트를 지울까요?" onConfirm={reset} />
          )}
        </div>
        <dl className="stats">
          <div>
            <dt>총 횟수</dt>
            <dd>{num(rec.pulls)}회</dd>
          </div>
          <div>
            <dt>쓴 쥬얼</dt>
            <dd>{num(rec.pulls * JEWELS_PER_PULL)}</dd>
          </div>
          <div>
            <dt>{names[3]}</dt>
            <dd>
              {num(rec.counts[2])} <small>{topRate}</small>
            </dd>
          </div>
          <div>
            <dt>픽업 획득</dt>
            <dd>{num(pickupGot + Object.values(rec.exchanged).reduce((a, b) => a + b, 0))}</dd>
          </div>
        </dl>
        {(pickups.length > 0 || rec.log.length > 0) && (
          <div className="sim-record-body">
            {pickups.length > 0 && (
              <ul className="sim-pick-got" aria-label="픽업별 획득">
                {pickups.map((c) => {
                  const pulled = rec.got[c.id] ?? 0;
                  const swapped = rec.exchanged[c.id] ?? 0;
                  const total = pulled + swapped;
                  return (
                    <li key={c.id} className={total === 0 ? "none" : undefined}>
                      <img {...fit(c.art, 32)} alt="" loading="lazy" />
                      <b title={`${c.name} ${c.title}`}>
                        <SupportTypeIcon type={c.supportType} />
                        {c.name}
                      </b>
                      <span>
                        {swapped > 0 && <small>교환 {num(swapped)}</small>}
                        {total === 0 ? "미획득" : lane === "support" ? <LimitBreak total={total} /> : `${num(total)}회`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {rec.log.length > 0 && (
              <ol className="sim-log" aria-label="뽑기 기록">
                {rec.log.map((l) => (
                  <li key={l.round}>
                    <span>
                      {l.round}번째 · {l.times === 10 ? "10연차" : "단차"}
                    </span>
                    <b>{l.top.length ? l.top.join(", ") : `${names[3]} 없음`}</b>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>
      {reveal && <GachaReveal key={reveal.key} run={reveal} lane={lane} names={names} tagOf={(c) => (c.pickup ? "픽업" : null)} onClose={closeReveal} retry={reveal.cards.length === 10 ? { label: "10연차 다시", onClick: () => pull(10) } : { label: "단차 다시", onClick: () => pull(1) }} />}
    </div>
  );
}
