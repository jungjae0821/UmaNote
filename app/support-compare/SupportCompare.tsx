"use client";

import { HoverLink } from "@/components/HoverLink";
import { Icon } from "@/components/Icon";
import {
  SUPPORT_TYPE_LABEL,
  SupportTypeIcon,
} from "@/components/SupportTypeIcon";
import { statArt } from "@/lib/art";
import type { SupportType } from "@/lib/gametora";
import { fit } from "@/lib/img";
import {
  EFFECT,
  facilityRow,
  friendshipGain,
  STAT_TYPES,
  type StatType,
} from "@/lib/supportCompare";
import type { TrainingLevel } from "@/lib/trainingValues";
import { useEffect, useMemo, useState } from "react";
import { readStoredJson, writeStoredJson } from "@/lib/storage";

export type CompareRow = {
  id: number;
  rarity: number;
  type: SupportType;
  lb: Record<number, number>[];
  conditional: boolean;
  name: string;
  title: string;
  art: string;
  released: boolean;
};

export type ScenarioOption = {
  key: string;
  name: string;
  released: boolean;
  values: TrainingLevel[];
};

type Pick = { id: number; lb: number };

type Saved = {
  scenario: string;
  level: number;
  /** 친구·그룹 카드는 특기 트레이닝이 없어 이 트레이닝 기준으로 계산한다 */
  facility: StatType;
  /** 비교에 담은 카드와 그 돌파 수 */
  picks: Pick[];
};

const KEY = "umanote:support-compare:v1";
const STAT_NAMES = ["스피드", "스태미나", "파워", "근성", "지능"];
const STAT_BONUS = [
  EFFECT.speedBonus,
  EFFECT.staminaBonus,
  EFFECT.powerBonus,
  EFFECT.gutsBonus,
  EFFECT.wisdomBonus,
];
const RARITY = ["", "R", "SR", "SSR"];
const LB_LABEL = ["명함", "1돌", "2돌", "3돌", "풀돌"];
/** 서포트 카드 편성 칸 수 */
const MAX_PICKS = 6;
const FX_HEAD: { label: string; title: string }[] = [
  { label: "우정", title: "우정 보너스" },
  { label: "컨디션", title: "컨디션 효과 증가" },
  { label: "트레이닝", title: "트레이닝 효과 증가" },
  { label: "보너스", title: "이 트레이닝에서 오르는 능력치의 보너스 합" },
  { label: "특기율", title: "특기율 증가" },
];

const pct = (v?: number) => (v ? `${Math.floor(v)}%` : "–");
const norm = (t: string) => t.replace(/\s/g, "").toLowerCase();
const isStat = (t: SupportType): t is StatType =>
  (STAT_TYPES as string[]).includes(t);

/** 표에 쓰는 효과 값 5개 (우정·컨디션·트레이닝·보너스·특기율). 보너스는 그 트레이닝에서 오르는 능력치 것만 더한다 */
function fxValues(
  effects: Record<number, number>,
  statCols: number[],
): { label: string; text: string; value: number }[] {
  const bonus = statCols.reduce(
    (a, c) =>
      a + (effects[STAT_BONUS[c]] ?? 0) + (effects[EFFECT.allStatBonus] ?? 0),
    0,
  );
  const spec = effects[EFFECT.specialty] ?? 0;
  return [
    {
      label: "우정",
      text: pct(effects[EFFECT.friendship]),
      value: effects[EFFECT.friendship] ?? 0,
    },
    {
      label: "컨디션",
      text: pct(effects[EFFECT.motivation]),
      value: effects[EFFECT.motivation] ?? 0,
    },
    {
      label: "트레이닝",
      text: pct(effects[EFFECT.training]),
      value: effects[EFFECT.training] ?? 0,
    },
    { label: "보너스", text: bonus ? `+${bonus}` : "–", value: bonus },
    {
      label: "특기율",
      text: spec ? String(Math.floor(spec)) : "–",
      value: spec,
    },
  ];
}

function CardFace({ r }: { r: CompareRow }) {
  return (
    <>
      <img {...fit(r.art, 40)} alt="" loading="lazy" width={40} height={40} />
      <span className="sc-name">
        <span className="sc-title" title={r.title}>
          <b className="sc-rarity">{RARITY[r.rarity]}</b> {r.title}
        </span>
        <span className="sc-char">
          <SupportTypeIcon type={r.type} />
          {r.name}
          {r.conditional && (
            <span
              className="tag"
              title="조건이 붙은 고유 효과는 계산에 넣지 않았습니다"
            >
              조건부
            </span>
          )}
          {!r.released && <span className="tag">미출시</span>}
        </span>
      </span>
    </>
  );
}

function LbSelect({
  r,
  value,
  onChange,
}: {
  r: CompareRow;
  value: number;
  onChange: (lb: number) => void;
}) {
  return (
    <select
      className="input sc-lb"
      aria-label={`${r.title} ${r.name} 돌파`}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {LB_LABEL.map((label, n) => (
        <option key={n} value={n}>
          {label}
        </option>
      ))}
    </select>
  );
}

const StatHead = ({ i }: { i: number }) => (
  <span
    className="stype"
    role="img"
    aria-label={STAT_NAMES[i]}
    title={STAT_NAMES[i]}
    style={{ backgroundImage: `url(${statArt(i)})` }}
  />
);

export function SupportCompare({
  rows,
  scenarios,
  defaultScenario,
}: {
  rows: CompareRow[];
  scenarios: ScenarioOption[];
  defaultScenario: string;
}) {
  const initial: Saved = {
    scenario: defaultScenario,
    level: 5,
    facility: "speed",
    picks: [],
  };
  const [s, setS] = useState<Saved>(initial);
  const [loaded, setLoaded] = useState(false);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  // 고른 조건과 비교에 담은 카드는 이 브라우저에 남긴다
  useEffect(() => {
    const saved = readStoredJson(
      KEY,
      (raw): Saved | null => {
        if (!raw) return null;
        const v = { ...initial, ...(raw as Partial<Saved>) };
        if (!scenarios.some((x) => x.key === v.scenario))
          v.scenario = defaultScenario;
        if (!STAT_TYPES.includes(v.facility)) v.facility = "speed";
        // 손으로 고쳤거나 예전 모양의 저장값도 화면을 깨지 않게 하나씩 검사한다
        if (!(Number.isInteger(v.level) && v.level >= 1 && v.level <= 5)) v.level = initial.level;
        v.picks = (Array.isArray(v.picks) ? (v.picks as unknown[]) : [])
          .filter((p): p is Pick => {
            if (!p || typeof p !== "object") return false;
            const { id, lb } = p as Partial<Pick>;
            return typeof id === "number" && byId.has(id) && Number.isInteger(lb) && lb! >= 0 && lb! <= 4;
          })
          .slice(0, MAX_PICKS);
        return {
          scenario: v.scenario,
          level: v.level,
          facility: v.facility,
          picks: v.picks,
        };
      },
      null,
    );
    if (saved) setS(saved);
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (loaded) writeStoredJson(KEY, s);
  }, [s, loaded]);

  const set = (p: Partial<Saved>) => setS((v) => ({ ...v, ...p }));
  const scenario = scenarios.find((x) => x.key === s.scenario) ?? scenarios[0];

  const picked = (id: number) => s.picks.some((p) => p.id === id);
  const full = s.picks.length >= MAX_PICKS;
  // 같은 카드도 돌파별로 비교하도록 여러 번 담을 수 있다. 6장이 차면 더 담지 않는다
  const addPick = (id: number) =>
    setS((v) => {
      if (v.picks.length >= MAX_PICKS) return v;
      // 이미 담은 카드면 아직 안 쓴 돌파 중 가장 높은 것으로 담는다
      const used = new Set(v.picks.filter((p) => p.id === id).map((p) => p.lb));
      const lb = [4, 3, 2, 1, 0].find((n) => !used.has(n)) ?? 4;
      return { ...v, picks: [...v.picks, { id, lb }] };
    });
  const removePick = (idx: number) =>
    setS((v) => ({ ...v, picks: v.picks.filter((_, i) => i !== idx) }));
  const setLb = (idx: number, lb: number) =>
    setS((v) => ({
      ...v,
      picks: v.picks.map((p, i) => (i === idx ? { ...p, lb } : p)),
    }));

  // 능력치 카드는 자기 타입의 특기 트레이닝, 친구·그룹 카드는 고른 트레이닝으로 계산하므로 타입이 달라도 함께 비교할 수 있다
  const compared = useMemo(
    () =>
      s.picks.flatMap((p) => {
        const r = byId.get(p.id);
        if (!r) return [];
        const facility = facilityRow(
          scenario.values,
          s.level,
          isStat(r.type) ? r.type : s.facility,
        );
        const cols = STAT_TYPES.map((_, i) => i).filter((i) => facility[i] > 0);
        const effects = r.lb[p.lb] ?? {};
        return [
          {
            r,
            lb: p.lb,
            gain: friendshipGain(effects, facility),
            fx: fxValues(effects, cols),
          },
        ];
      }),
    [s.picks, s.level, s.facility, scenario, byId],
  );
  const hasFree = compared.some((c) => !isStat(c.r.type));

  // 칸마다 가장 큰 값을 표시한다 (두 장 이상일 때)
  const best = useMemo(() => {
    const max = (vals: number[]) =>
      compared.length > 1 ? Math.max(...vals) : Infinity;
    return {
      stats: STAT_TYPES.map((_, i) =>
        max(compared.map((c) => c.gain.stats[i])),
      ),
      pt: max(compared.map((c) => c.gain.skillPt)),
      total: max(compared.map((c) => c.gain.total)),
      fx: FX_HEAD.map((_, i) => max(compared.map((c) => c.fx[i].value))),
    };
  }, [compared]);
  const isBest = (v: number, top: number) =>
    v > 0 && v === top ? "sc-best" : "";

  const [query, setQuery] = useState("");
  const candidates = useMemo(() => {
    const q = norm(query);
    if (!q) return [];
    return rows
      .filter((r) =>
        norm(`${r.name}${r.title}${SUPPORT_TYPE_LABEL[r.type]}`).includes(q),
      )
      .sort(
        (a, b) =>
          b.rarity - a.rarity ||
          Number(b.released) - Number(a.released) ||
          b.id - a.id,
      )
      .slice(0, 8);
  }, [rows, query]);

  return (
    <div className="sc">
      <section className="panel glass sc-controls" aria-label="조건">
        <label className="sc-field">
          <span>시나리오</span>
          <select
            className="input"
            value={scenario.key}
            onChange={(e) => set({ scenario: e.target.value })}
          >
            {scenarios.map((o) => (
              <option key={o.key} value={o.key}>
                {o.released ? o.name : `${o.name} (미출시)`}
              </option>
            ))}
          </select>
        </label>
        <div className="sc-field">
          <span>트레이닝 Lv</span>
          <div className="seg" role="group" aria-label="트레이닝 Lv">
            {[1, 2, 3, 4, 5].map((lv) => (
              <button
                key={lv}
                type="button"
                aria-pressed={s.level === lv}
                onClick={() => set({ level: lv })}
              >
                {lv}
              </button>
            ))}
          </div>
        </div>
        {hasFree && (
          <div className="sc-field">
            <span title="친구·그룹 카드는 특기 트레이닝이 없어 여기서 고른 트레이닝으로 계산합니다">
              친구·그룹 트레이닝
            </span>
            <div
              className="seg"
              role="group"
              aria-label="친구·그룹 카드 트레이닝"
            >
              {STAT_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={s.facility === t}
                  onClick={() => set({ facility: t })}
                  aria-label={SUPPORT_TYPE_LABEL[t]}
                  title={SUPPORT_TYPE_LABEL[t]}
                >
                  <SupportTypeIcon type={t} />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="sc-field sc-search sc-adder">
          <label htmlFor="sc-add">
            카드 추가 {s.picks.length}/{MAX_PICKS}
          </label>
          <span className="search-field">
            <Icon name="search" />
            <input
              id="sc-add"
              className="input"
              type="search"
              autoComplete="off"
              value={full ? "" : query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                full
                  ? `최대 ${MAX_PICKS}장까지 담을 수 있습니다`
                  : "캐릭터 이름, 카드 이름"
              }
              disabled={full}
              aria-controls="sc-add-results"
            />
          </span>
          {candidates.length > 0 && !full && (
            <ul
              id="sc-add-results"
              className="sc-add-results"
              aria-label="추가할 카드"
            >
              {candidates.map((r) => {
                const on = picked(r.id);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      className="sc-card-link"
                      onClick={() => {
                        addPick(r.id);
                        setQuery("");
                      }}
                    >
                      <CardFace r={r} />
                      <span className="sc-add-state">
                        {on ? <Icon name="check" /> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section
        className="panel glass sc-table-wrap"
        aria-label="고른 카드 비교"
      >
        {compared.length === 0 ? (
          <p className="empty">담은 카드가 없습니다.</p>
        ) : (
          <>
            <table className="sc-table sc-pick-wide">
              <thead>
                <tr>
                  <th scope="col" className="sc-card">
                    카드
                  </th>
                  <th scope="col">돌파</th>
                  {STAT_TYPES.map((_, i) => (
                    <th key={i} scope="col" className="num">
                      <StatHead i={i} />
                    </th>
                  ))}
                  <th scope="col" className="num" title="스킬 Pt">
                    Pt
                  </th>
                  <th
                    scope="col"
                    className="num"
                    title="능력치 합 (스킬 Pt 제외)"
                  >
                    합계
                  </th>
                  {FX_HEAD.map((h) => (
                    <th
                      key={h.label}
                      scope="col"
                      className="num sc-fx"
                      title={h.title}
                    >
                      {h.label}
                    </th>
                  ))}
                  <th scope="col">
                    <span className="sr-only">빼기</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {compared.map(({ r, lb, gain, fx }, idx) => (
                  // 한도돌파를 바꾸면 lb가 바뀌므로 key에 넣지 않는다(넣으면 줄이 새로 그려져 고르던 칸의 포커스를 잃는다)
                  <tr key={idx}>
                    <td className="sc-card">
                      <HoverLink
                        href={`/characters/s${r.id}`}
                        className="sc-card-link"
                      >
                        <CardFace r={r} />
                      </HoverLink>
                    </td>
                    <td>
                      <LbSelect
                        r={r}
                        value={lb}
                        onChange={(v) => setLb(idx, v)}
                      />
                    </td>
                    {STAT_TYPES.map((_, i) => (
                      <td
                        key={i}
                        className={`num ${isBest(gain.stats[i], best.stats[i])}`}
                      >
                        {gain.stats[i] || "–"}
                      </td>
                    ))}
                    <td className={`num ${isBest(gain.skillPt, best.pt)}`}>
                      {gain.skillPt}
                    </td>
                    <td
                      className={`num sc-total ${isBest(gain.total, best.total)}`}
                    >
                      {gain.total}
                    </td>
                    {fx.map((f, i) => (
                      <td
                        key={f.label}
                        className={`num sc-fx ${isBest(f.value, best.fx[i])}`}
                      >
                        {f.text}
                      </td>
                    ))}
                    <td className="sc-remove">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`${r.name} 빼기`}
                        title="빼기"
                        onClick={() => removePick(idx)}
                      >
                        <Icon name="close" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* 좁은 화면: 카드를 열로, 수치를 줄로 돌려 놓아 한눈에 비교한다 */}
            <table className="sc-table sc-pick-tall">
              <thead>
                <tr>
                  <th scope="col" className="sc-tall-label">
                    <span className="sr-only">항목</span>
                  </th>
                  {compared.map(({ r, lb }, idx) => (
                    <th key={idx} scope="col" className="sc-tall-card">
                      <HoverLink
                        href={`/characters/s${r.id}`}
                        className="sc-tall-face"
                        title={`${RARITY[r.rarity]} ${r.title} ${r.name}`}
                      >
                        <img
                          {...fit(r.art, 40)}
                          alt={r.name}
                          loading="lazy"
                          width={40}
                          height={40}
                        />
                        <span className="sc-tall-name">{r.name}</span>
                      </HoverLink>
                      <LbSelect
                        r={r}
                        value={lb}
                        onChange={(v) => setLb(idx, v)}
                      />
                      <button
                        type="button"
                        className="sc-tall-remove"
                        aria-label={`${r.name} 빼기`}
                        title="빼기"
                        onClick={() => removePick(idx)}
                      >
                        <Icon name="close" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {STAT_TYPES.map((_, i) =>
                  compared.some((c) => c.gain.stats[i] > 0) ? (
                    <tr key={i}>
                      <th scope="row" className="sc-tall-label">
                        <StatHead i={i} />
                      </th>
                      {compared.map(({ gain }, idx) => (
                        <td
                          key={idx}
                          className={`num ${isBest(gain.stats[i], best.stats[i])}`}
                        >
                          {gain.stats[i] || "–"}
                        </td>
                      ))}
                    </tr>
                  ) : null,
                )}
                <tr>
                  <th scope="row" className="sc-tall-label">
                    스킬 Pt
                  </th>
                  {compared.map(({ gain }, idx) => (
                    <td
                      key={idx}
                      className={`num ${isBest(gain.skillPt, best.pt)}`}
                    >
                      {gain.skillPt}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sc-tall-label"
                    title="능력치 합 (스킬 Pt 제외)"
                  >
                    합계
                  </th>
                  {compared.map(({ gain }, idx) => (
                    <td
                      key={idx}
                      className={`num sc-total ${isBest(gain.total, best.total)}`}
                    >
                      {gain.total}
                    </td>
                  ))}
                </tr>
                {FX_HEAD.map((h, i) => (
                  <tr key={h.label} className="sc-tall-fx">
                    <th scope="row" className="sc-tall-label" title={h.title}>
                      {h.label}
                    </th>
                    {compared.map(({ fx }, idx) => (
                      <td
                        key={idx}
                        className={`num ${isBest(fx[i].value, best.fx[i])}`}
                      >
                        {fx[i].text}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </div>
  );
}
