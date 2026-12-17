"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { pickupLabel, type ViewBanner } from "@/lib/bannerView";
import { formatFull, formatPickupDday, formatMd, formatMdTime, weekday, showEstimate } from "@/lib/dates";
import { useNow, useToday } from "@/lib/useToday";
import { CEILING, DAILY_MISSION_JEWELS, jewelPackVisible, JEWELS_PER_PULL, MONTHLY, planTargets, SHOP_MONTHLY, TRAINING_PASS, type Income, type JewelPackSale, type PassPlan, type PlanStep } from "@/lib/jewelPlan";
import {
  competitionIncomes,
  giftIncomes,
  LEGEND_RACE_FIRST_WIN,
  LEGEND_RUNS_PER_DAY,
  LOGIN_BONUS,
  LOH_RANKS,
  lohJewels,
  TEAM_TRIALS_WEEKLY,
  type CmLeague,
  type CmResult,
  type Scheduled,
  type TeamClass,
} from "@/lib/jewelSources";
import { CIRCLE_RANKS, packPrice, packTitle, type CircleRank } from "@/lib/calcOptions";
import { Icon } from "@/components/Icon";
import { CRYSTAL_FIELDS, CRYSTAL_NAMES } from "@/lib/rewards";
import { rewardNameKo } from "@/lib/rewardNameKo";
import { currentJewels, DEFAULT_PLAN_PULLS, EMPTY_CALC, readCalc, readJewels, TRAINING_PER_DAY_MAX, writeCalc, writeJewels, writeSummary, type CalcInput, type Jewels, type SavedJewels } from "@/lib/jewels";
import { DAILY_RESET_HOUR, dailyDoneToday, dailyJewels, gameDay } from "@/lib/dailyReset";
import { allOf, atLeastOne, exchanges, expectedCount, formatChance } from "@/lib/pullOdds";
import { formatRate } from "@/lib/gachaPool";
import { useWishlist } from "@/lib/useWishlist";
import { PickupPicker } from "./PickupPicker";
import { fit } from "@/lib/img";

const num = (n: number) => n.toLocaleString("ko-KR");
const LANE_NAME = { train: "육성", support: "서포트" } as const;
/** 흑우팩 n회 값: 한국 가격을 아는 크기만 "198,000원"처럼, 모르면 빈 글 */
const wonOf = (s: JewelPackSale, n: number) => {
  const price = packPrice(s);
  return price === null ? "" : `${num(price * n)}원`;
};

const { standard: PASS_STD, premium: PASS_PRE } = TRAINING_PASS;
const PASS_OPTIONS: { value: PassPlan; label: string }[] = [
  { value: "none", label: "포함하지 않음" },
  { value: "standard", label: `무료 보상만 · 매달 쥬얼 ${num(PASS_STD.free)}개·티켓 ${PASS_STD.trainTickets}장` },
  { value: "premium", label: `프리미엄 패스 · 유료 ${num(PASS_PRE.paidOnBuy)}개 + 매달 쥬얼 ${num(PASS_STD.free + PASS_PRE.free)}개·티켓 ${PASS_STD.trainTickets + PASS_PRE.trainTickets}장` },
];
const CIRCLE_OPTIONS = [{ value: "", label: "포함하지 않음" }, ...CIRCLE_RANKS.map((r) => ({ value: r.id, label: `${r.id} (${r.rank}) · 매달 쥬얼 ${num(r.jewels)}개` }))];
const TEAM_OPTIONS = [{ value: "0", label: "포함하지 않음" }, ...[6, 5, 4, 3, 2, 1].map((c) => ({ value: String(c), label: `클래스 ${c} · 매주 쥬얼 ${num(TEAM_TRIALS_WEEKLY[c])}개` }))];
const CM_RESULT_OPTIONS: { value: CmResult; label: string }[] = [
  { value: "none", label: "포함하지 않음" },
  { value: "A1", label: "A결승 1위" },
  { value: "A2", label: "A결승 2위" },
  { value: "A3", label: "A결승 3위" },
  { value: "B1", label: "B결승 1위" },
  { value: "B2", label: "B결승 2위" },
  { value: "B3", label: "B결승 3위" },
  { value: "out", label: "결승 4위 이하" },
];
const LOH_OPTIONS = [{ value: "-1", label: "포함하지 않음" }, ...LOH_RANKS.map((r, i) => ({ value: String(i), label: `${r.name} · 누적 쥬얼 ${num(lohJewels(i))}개` })).reverse()];

const SOURCE_NAME: Record<Income["source"], string> = {
  story: "스토리 이벤트 보상",
  limited: "기간 한정 미션 · 일본 일정 +476일로 예상",
  cm: "챔피언스 미팅 결승",
  legend: "레전드 레이스 첫 1착",
  loh: "리그 오브 히어로즈 랭크",
  gift: "운영 선물 · 일본 공지 +476일로 예상",
  login: "특별 로그인 보너스 · 일본 공지 +476일로 예상",
};

const GIFT_INCOMES = giftIncomes();

/** 게임에서 실제로 가질 수 있는 양보다 넉넉한 상한. 숫자를 잘못 눌러 결과가 터무니없이 커지는 것을 막는다 */
const MAX_COUNT = 9_999_999;

function toCount(value: string): number {
  // 아주 긴 숫자를 붙여 넣으면 Infinity가 되므로 NaN만 0으로 보고 나머지는 상한으로 자른다
  const n = Math.floor(Number(value.replace(/[^\d]/g, "")));
  return Number.isNaN(n) ? 0 : Math.min(n, MAX_COUNT);
}

function NumberField({ id, label, unit, value, onChange }: { id: string; label: string; unit: string; value: number; onChange: (n: number) => void }) {
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <span className="num-input">
        <input id={id} className="input" type="text" inputMode="numeric" autoComplete="off" value={value === 0 ? "" : num(value)} placeholder="0" onChange={(e) => onChange(toCount(e.target.value))} />
        <em>{unit}</em>
      </span>
    </label>
  );
}

/** 하루 추가 쥬얼처럼 음수도 넣는 칸. "-"만 친 상태도 입력 중으로 보여 준다 */
function SignedField({ id, label, unit, value, onChange }: { id: string; label: string; unit: string; value: number; onChange: (n: number) => void }) {
  const [minus, setMinus] = useState(false);
  const shown = value === 0 ? (minus ? "-" : "") : num(value);
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <span className="num-input">
        <input
          id={id}
          className="input"
          type="text"
          inputMode="text"
          autoComplete="off"
          value={shown}
          placeholder="0"
          onChange={(e) => {
            const raw = e.target.value.trim();
            const negative = raw.startsWith("-") || raw.startsWith("−");
            const n = Math.min(toCount(raw), TRAINING_PER_DAY_MAX);
            setMinus(negative && n === 0);
            onChange(negative ? -n : n);
          }}
        />
        <em>{unit}</em>
      </span>
    </label>
  );
}

function SelectField({ id, label, value, options, onChange }: { id: string; label: ReactNode; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

type Props = { today: number; targets: ViewBanner[]; incomes: Income[]; schedule: Scheduled[]; packs: JewelPackSale[] };

export function Calculator({ today: serverToday, targets: allTargets, incomes, schedule, packs: allPacks }: Props) {
  const [form, setForm] = useState<CalcInput>(EMPTY_CALC);
  // 보유 쥬얼은 입력한 값과 입력 시각으로 저장하고, 화면에는 그 뒤 일일 초기화만큼 데일리를 더한 값을 보여준다
  const [saved, setSaved] = useState<SavedJewels | null>(null);
  const [now, setNow] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const today = useToday(serverToday);
  const serverNow = useNow();

  useEffect(() => {
    let calc = readCalc();
    // 미래시·홈에서 "계산하기"로 넘어오면 /calculator?add=<배너 ID>의 픽업을 계획에 넣고 그 픽업을 보여 준다
    const params = new URLSearchParams(window.location.search);
    const add = Number(params.get("add"));
    if (params.has("add")) {
      const target = allTargets.find((g) => g.id === add && g.end >= serverToday);
      if (target && !calc.plans.some((pp) => pp.id === add)) {
        calc = { ...calc, plans: [...calc.plans, { id: add, pulls: DEFAULT_PLAN_PULLS }] };
        writeCalc(calc);
      }
      if (target) setSelectedId(add);
      params.delete("add");
      const qs = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
    }
    setForm(calc);
    setSaved(readJewels());
    setNow(Date.now());
    setLoaded(true);
    // 열어 둔 채 05:00을 넘겨도 데일리가 더해지게 1분마다 시각을 갱신한다
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const owned = saved ? currentJewels(saved, form, now) : { paid: 0, free: 0, accrual: { days: 0, jewels: 0 }, circle: { months: 0, jewels: 0 } };
  // 입력한 게임 날짜 안이면 오늘 데일리는 입력값에 들어 있으므로 앞으로 받을 몫에서 뺀다
  const todayDailyDone = saved !== null && now > 0 && dailyDoneToday(saved.savedAt, now);
  // 계산은 게임 날짜(05:00에 바뀜)로 한다. 자정~05:00에는 아직 전날이라 그날 05:00에 받을 데일리·선물을 앞으로 받을 몫으로 센다
  const planToday = serverNow !== null ? gameDay(serverNow * 1000) : now > 0 ? gameDay(now) : today;

  // 끝나지 않은 픽업은 시작한 뒤에도 남겨 둔다 (서버 시각을 받기 전에는 날짜로)
  const targets = useMemo(() => allTargets.filter((g) => (serverNow === null ? g.end >= today : serverNow < g.endTs)), [allTargets, today, serverNow]);
  // 판매가 끝난 흑우팩과 시작 4달 전이 안 된 판매는 보이지 않는다 (jewelPackVisible). 저장한 구매 횟수는 숨겨져도 지우지 않는다
  const packs = useMemo(() => allPacks.filter((s) => jewelPackVisible(s, today, serverNow)), [allPacks, today, serverNow]);
  const packBuys = (s: JewelPackSale) => Math.min(s.count, form.jewelPacks[s.id] ?? 0);

  function setPackBuys(next: Record<string, number>) {
    // 판매가 끝나 목록에서 빠진 것과 0회는 저장값에서 정리한다
    const live = new Set(allPacks.map((s) => s.id));
    update({ jewelPacks: Object.fromEntries(Object.entries({ ...form.jewelPacks, ...next }).filter(([id, n]) => n > 0 && live.has(id))) });
  }

  function update(patch: Partial<CalcInput>) {
    // 월정액을 바꾸면 하루에 더하는 양이 달라지므로, 지금까지 더한 값을 먼저 확정해 둔다
    if ("monthly" in patch && saved && patch.monthly !== form.monthly) setSaved(writeJewels(owned));
    setForm((prev) => {
      const next = { ...prev, ...patch };
      writeCalc(next);
      return next;
    });
  }

  function updateJewels(patch: Partial<Jewels>) {
    setSaved(writeJewels({ paid: owned.paid, free: owned.free, ...patch }));
  }

  // 고른 픽업을 시작일 순으로 (진행 중인 픽업이 맨 위). 이미 끝나서 목록에서 빠진 픽업은 계산하지 않는다
  const chosen = useMemo(() => {
    const byId = new Map(targets.map((g) => [g.id, g]));
    return form.plans
      .flatMap((pp, order) => {
        const g = byId.get(pp.id);
        return g ? [{ banner: g, pulls: pp.pulls, order }] : [];
      })
      .sort((a, b) => a.banner.start - b.banner.start || a.banner.end - b.banner.end || a.order - b.order);
  }, [targets, form.plans]);

  function setPlans(plans: CalcInput["plans"]) {
    // 이미 지난 픽업은 저장값에서도 정리한다
    const live = new Set(targets.map((g) => g.id));
    update({ plans: plans.filter((pp) => live.has(pp.id)) });
  }

  function togglePlan(id: number) {
    if (form.plans.some((pp) => pp.id === id)) {
      setPlans(form.plans.filter((pp) => pp.id !== id));
      return;
    }
    setPlans([...form.plans, { id, pulls: DEFAULT_PLAN_PULLS }]);
    setSelectedId(id);
  }

  const steps = useMemo(() => {
    if (chosen.length === 0) return [];
    return planTargets(
      {
        today: planToday,
      paid: owned.paid,
      free: owned.free,
      trainTickets: form.trainTickets,
      supportTickets: form.supportTickets,
      rainbowShards: form.rainbowShards,
      goldShards: form.goldShards,
      monthly: form.monthly,
      trainingPerDay: form.trainingPerDay,
      pass: form.pass,
      teamClass: form.teamClass,
      circleRank: form.circleRank,
      shop: form.shop,
      jewelPacks: packs,
      jewelPackBuys: form.jewelPacks,
      incomes: [...incomes, ...GIFT_INCOMES, ...competitionIncomes(schedule, form)],
      todayDailyDone,
      },
      chosen.map((c) => ({ start: c.banner.start, end: c.banner.end, lane: c.banner.lane, paidOnly: c.banner.paidOnly, pulls: c.pulls, freePulls: c.banner.freePulls })),
    );
  }, [chosen, planToday, form, owned.paid, owned.free, todayDailyDone, incomes, schedule, packs]);

  const selectedIndex = Math.max(0, chosen.findIndex((c) => c.banner.id === selectedId));
  const selected = chosen[selectedIndex];
  const selectedStep = steps[selectedIndex];

  useEffect(() => {
    if (!loaded) return;
    // 홈에는 가장 가까운 계획 픽업을 보여준다
    const first = chosen[0];
    const step = steps[0];
    writeSummary(
      first && step
        ? {
            targetName: pickupLabel(first.banner, 1),
            targetDay: first.banner.start,
            jewels: step.before.free + step.before.paid,
            pulls: step.available,
            plans: chosen.map((c, i) => ({ id: c.banner.id, jewels: steps[i].before.free + steps[i].before.paid, pulls: steps[i].available })),
          }
        : null,
    );
  }, [loaded, chosen, steps]);

  const addable = targets.filter((g) => !form.plans.some((pp) => pp.id === g.id));
  // 미래시에서 찜했지만 아직 계획에 없는 픽업
  const wish = useWishlist();
  const wishIds = new Set(wish.list ? targets.filter((g) => wish.has(g.id)).map((g) => g.id) : []);
  const chosenIds = new Set(chosen.map((c) => c.banner.id));
  const wishAddable = wish.list ? addable.filter((g) => wish.has(g.id)) : [];

  return (
    <div className="calc">
      <form className="calc-form stack" onSubmit={(e) => e.preventDefault()} aria-label="보유량과 목표">
        <section className="panel glass">
          <h2 className="calc-h">보유</h2>
          <div className="calc-grid2 calc-owned">
            <NumberField id="c-free" label="무료 쥬얼" unit="개" value={owned.free} onChange={(free) => updateJewels({ free })} />
            <NumberField id="c-paid" label="유료 쥬얼" unit="개" value={owned.paid} onChange={(paid) => updateJewels({ paid })} />
            <NumberField id="c-tt" label="육성 티켓" unit="장" value={form.trainTickets} onChange={(trainTickets) => update({ trainTickets })} />
            <NumberField id="c-st" label="서포트 티켓" unit="장" value={form.supportTickets} onChange={(supportTickets) => update({ supportTickets })} />
            <NumberField id="c-rs" label="무지개 결정 조각" unit="개" value={form.rainbowShards} onChange={(rainbowShards) => update({ rainbowShards })} />
            <NumberField id="c-gs" label="금 결정 조각" unit="개" value={form.goldShards} onChange={(goldShards) => update({ goldShards })} />
          </div>
          <p className="calc-daily" aria-live="polite">
            무료 쥬얼은 <b>오늘 데일리 미션까지 받은 개수</b>로 넣어 주세요.{" "}
            {saved && (owned.accrual.days > 0 || owned.circle.months > 0)
              ? `${formatMdTime(Math.floor(saved.savedAt / 1000))}에 넣은 ${num(saved.free)}개에 그 뒤 ${[owned.accrual.days > 0 ? `데일리 ${owned.accrual.days}일치 ${num(owned.accrual.jewels)}개` : "", owned.circle.months > 0 ? `서클 월간 보상 ${owned.circle.months}회 ${num(owned.circle.jewels)}개` : ""].filter(Boolean).join("와 ")}를 더했습니다. 게임과 다르면 다시 넣어 주세요.`
              : `그다음부터는 매일 ${String(DAILY_RESET_HOUR).padStart(2, "0")}:00 초기화 때 ${form.monthly ? `하루 ${num(dailyJewels(true))}개(데일리 미션 ${num(DAILY_MISSION_JEWELS)} + 월정액 ${num(MONTHLY.freePerDay)})` : `데일리 미션 ${num(DAILY_MISSION_JEWELS)}개`}가 자동으로 더해집니다.`}
          </p>
        </section>

        <section className="panel glass calc-rewards">
          <h2 className="calc-h">받을 보상</h2>
          <div className="calc-grid2 calc-checks">
            <label className="check">
              <input type="checkbox" checked={form.monthly} onChange={(e) => update({ monthly: e.target.checked })} />
              <span>
                월정액을 계속 구매
                <small>
                  구매 시 유료 {num(MONTHLY.paidOnBuy)}개, {MONTHLY.days}일간 매일 무료 {num(MONTHLY.freePerDay)}개
                </small>
              </span>
            </label>
            <label className="check">
              <input type="checkbox" checked={form.legendRace} onChange={(e) => update({ legendRace: e.target.checked })} />
              <span>
                레전드 레이스에서 1착
                <small>상대가 열린 날 첫 1착마다 쥬얼 {num(LEGEND_RACE_FIRST_WIN)}개. 출주 미션 조각은 체크하지 않아도 하루 {LEGEND_RUNS_PER_DAY}회씩 달려 6·9·12회를 채운 날 받는 것으로 계산합니다.</small>
              </span>
            </label>
          </div>
          {/* 체크 카드와 드롭다운을 한 그리드에 섞으면 키가 다른 칸끼리 같은 줄에 놓여 어긋난다.
              넓을 때는 시즌 패스·팀 경기장·서클 세 칸, 대회 셋도 세 칸으로 줄을 맞춘다 */}
          <div className="calc-grid2 calc-selects">
            <SelectField id="c-pass" label="시즌 패스" value={form.pass} options={PASS_OPTIONS} onChange={(v) => update({ pass: v as PassPlan })} />
            <SelectField id="c-team" label="팀 경기장 클래스 (매주 월요일 지급)" value={String(form.teamClass)} options={TEAM_OPTIONS} onChange={(v) => update({ teamClass: Number(v) as TeamClass })} />
            <SelectField id="c-circle" label="서클 랭크 (매달 초 지급)" value={form.circleRank} options={CIRCLE_OPTIONS} onChange={(v) => update({ circleRank: v as CircleRank })} />
            <SelectField
              id="c-cml"
              label="챔피언스 미팅 리그"
              value={form.cmLeague}
              options={[
                { value: "grade", label: "그레이드 리그" },
                { value: "open", label: "오픈 리그" },
              ]}
              onChange={(v) => update({ cmLeague: v as CmLeague })}
            />
            <SelectField id="c-cmr" label="챔피언스 미팅 결승 순위 (매회 동일)" value={form.cmResult} options={CM_RESULT_OPTIONS} onChange={(v) => update({ cmResult: v as CmResult })} />
            <SelectField id="c-loh" label="리그 오브 히어로즈 최종 랭크" value={String(form.lohRank)} options={LOH_OPTIONS} onChange={(v) => update({ lohRank: Number(v) })} />
          </div>
          <div className="calc-grid2 calc-selects">
            <SignedField id="c-train" label="하루 추가 쥬얼 (데일리·월정액·이벤트 제외)" unit="개" value={form.trainingPerDay} onChange={(trainingPerDay) => update({ trainingPerDay })} />
          </div>
        </section>

        <section className="panel glass">
          <h2 className="calc-h">상점 월간 교환 (매달 1일 초기화)</h2>
          <div className="calc-grid2">
            {SHOP_MONTHLY.map((s) => (
              <label key={s.id} className="check">
                <input
                  type="checkbox"
                  checked={form.shop.includes(s.id)}
                  onChange={(e) => update({ shop: e.target.checked ? [...form.shop, s.id] : form.shop.filter((x) => x !== s.id) })}
                />
                <span>
                  {s.name}
                  <small>
                    {s.perMonth > 0 ? `장당 ${s.cost} · 육성·서포트 티켓 매달 각 ${s.perMonth}장` : `${s.cost} · 무지개·금 결정 조각 매달 각 ${s.shardsPerMonth}개`}
                  </small>
                </span>
              </label>
            ))}
          </div>
        </section>

        {packs.length > 0 && (
          <details className="panel glass calc-packs">
            {/* 판매가 많아 기본은 접어 두고, 접힌 상태에서도 고른 양은 제목 옆에 보여 준다 */}
            <summary className="calc-h">
              <h2>흑우팩 (기간 한정 패키지)</h2>
              <small>
                {(() => {
                  const n = packs.reduce((a, s) => a + packBuys(s), 0);
                  const won = packs.reduce((a, s) => a + packBuys(s) * (packPrice(s) ?? 0), 0);
                  return n > 0 ? `${n}회${won > 0 ? ` · ${num(won)}원` : ""} · 유료 쥬얼 ${num(packs.reduce((a, s) => a + packBuys(s) * s.jewels, 0))}개` : "사지 않음";
                })()}
              </small>
              <Icon name="chevronDown" />
            </summary>
            <div className="calc-grid2">
              {packs.map((s) => (
                <SelectField
                  key={s.id}
                  id={`c-${s.id}`}
                  label={
                    <>
                      {s.sale} {formatFull(s.startKr)}~{formatMd(s.endKr)} ·{" "}
                      {s.title ? (
                        <>
                          {s.title} (쥬얼 <b className="calc-pack-jewels">{num(s.jewels)}개</b>)
                        </>
                      ) : (
                        <>
                          쥬얼 <b className="calc-pack-jewels">{num(s.jewels)}개</b> 팩
                        </>
                      )}
                    </>
                  }
                  value={String(packBuys(s))}
                  options={Array.from({ length: s.count + 1 }, (_, n) => ({
                    value: String(n),
                    label:
                      n === 0
                        ? `사지 않음 (최대 ${s.count}회${packPrice(s) !== null ? ` · 1회 ${wonOf(s, 1)}` : ""})`
                        : `${n}회${n === s.count ? "(최대)" : ""} · ${[wonOf(s, n), `유료 쥬얼 ${num(s.jewels * n)}개`].filter(Boolean).join(" · ")}`,
                  }))}
                  onChange={(v) => setPackBuys({ [s.id]: Number(v) })}
                />
              ))}
            </div>
            <div className="calc-pack-actions">
              <button type="button" className="btn" onClick={() => setPackBuys(Object.fromEntries(packs.map((s) => [s.id, s.count])))}>
                모두 최대로
              </button>
              <button type="button" className="btn" onClick={() => setPackBuys(Object.fromEntries(packs.map((s) => [s.id, 0])))}>
                모두 사지 않음
              </button>
            </div>
          </details>
        )}

        <section className="panel glass">
          <h2 className="calc-h">뽑을 픽업</h2>
          {chosen.length > 0 && (
            <ol className="plan-list">
              {chosen.map((c) => (
                <li key={c.banner.id}>
                  <span className="res-faces">
                    {c.banner.pickups.slice(0, 2).map((pk) => (
                      <img key={pk.id} {...fit(pk.art, 44)} alt="" />
                    ))}
                  </span>
                  <span className="plan-name">
                    {pickupLabel(c.banner)}
                    <small>
                      <span className={`tag ${c.banner.lane}`}>{LANE_NAME[c.banner.lane]}</span>
                      {c.banner.paidOnly && <span className="tag">유료 쥬얼 전용</span>}
                      {c.banner.selectPickup && <span className="tag">셀렉트</span>}
                      {c.banner.freePulls > 0 && <span className="tag">무료 {num(c.banner.freePulls)}회</span>}
                      {formatFull(c.banner.start)} · {formatPickupDday(c.banner.start, c.banner.end, today)}
                      {showEstimate(c.banner.estimated, c.banner.start) && " · 날짜 예상"}
                    </small>
                  </span>
                  <span className="plan-pulls">
                    <NumberField
                      id={`c-pulls-${c.banner.id}`}
                      label="돌릴 횟수"
                      unit="회"
                      value={c.pulls}
                      onChange={(pulls) => setPlans(form.plans.map((pp) => (pp.id === c.banner.id ? { ...pp, pulls: Math.min(pulls, 9999) } : pp)))}
                    />
                  </span>
                  <button type="button" className="plan-remove" aria-label={`${pickupLabel(c.banner, 1)} 빼기`} onClick={() => setPlans(form.plans.filter((pp) => pp.id !== c.banner.id))}>
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="calc-pick-actions">
            <button type="button" className="btn primary" onClick={() => setPicking(true)}>
              <Icon name="cards" />
              픽업 고르기
            </button>
            {wishAddable.length > 0 && (
              <button
                type="button"
                className="btn calc-wish"
                onClick={() => {
                  setPlans([...form.plans, ...wishAddable.map((g) => ({ id: g.id, pulls: DEFAULT_PLAN_PULLS }))]);
                  setSelectedId(wishAddable[0].id);
                }}
              >
                <Icon name="star" />
                찜한 픽업 {wishAddable.length}개 추가
              </button>
            )}
          </div>
        </section>
      </form>

      <PickupPicker open={picking} onClose={() => setPicking(false)} targets={targets} today={today} chosenIds={chosenIds} wishIds={wishIds} onToggle={togglePlan} />

      <section id="calc-result" className="calc-result panel glass" aria-busy={!loaded} aria-live="polite">
        {!selected || !selectedStep ? (
          <p className="empty">픽업을 고르면 시작일까지 모이는 쥬얼과 뽑기 횟수를 보여 줍니다. 여러 개를 고르면 앞 픽업에서 쓴 만큼 빼고 이어서 계산합니다.</p>
        ) : (
          <>
            {chosen.length > 1 && <Timeline chosen={chosen} steps={steps} selectedIndex={selectedIndex} onSelect={setSelectedId} />}
            <Result target={selected.banner} planned={selected.pulls} today={today} owned={owned.free + owned.paid} teamClass={form.teamClass} step={selectedStep} />
          </>
        )}
      </section>

      {selected && selectedStep && (
        <a href="#calc-result" className="calc-sticky glass">
          <span>
            {pickupLabel(selected.banner, 1)} · {formatPickupDday(selected.banner.start, selected.banner.end, today)}
          </span>
          <b>
            {num(selectedStep.available)}회 · {num(selectedStep.before.free + selectedStep.before.paid)} 쥬얼
          </b>
        </a>
      )}
    </div>
  );
}

/**
 * 계획한 횟수(0회면 모을 수 있는 횟수)를 돌릴 때 ★3·SSR 픽업이 나올 확률.
 * 10번째 칸 보정은 ★1을 ★2로 옮길 뿐이라 ★3·SSR 확률은 매 칸 같다 (lib/gachaDraw.ts)
 */
function PickupOdds({ target, pulls, planned }: { target: ViewBanner; pulls: number; planned: number }) {
  const tops = target.pickups.filter((p) => p.rarity === 3);
  const known = tops.filter((p) => p.rate > 0);
  if (pulls <= 0 || (tops.length === 0 && target.pickupNames.length === 0)) return null;

  const swaps = exchanges(pulls, CEILING);
  const top = target.lane === "train" ? "★3" : "SSR";
  // 알려진 확률이 없으면 계산하지 않고 이유만 적는다 (일본 공지로만 알려진 새 픽업 등)
  if (known.length === 0) {
    return (
      <div className="res-odds">
        <h2 className="res-h">픽업이 나올 확률</h2>
        <p className="res-odds-note">이 픽업은 아직 제공 비율이 나오지 않아 확률을 계산하지 않았습니다.</p>
      </div>
    );
  }
  const all = known.length > 1 ? allOf(known.map((p) => p.rate), pulls, swaps) : null;

  return (
    <div className="res-odds">
      <h2 className="res-h">
        픽업이 나올 확률 <small>{planned === 0 ? `모을 수 있는 ${num(pulls)}회를 다 돌리면` : pulls < planned ? `계획 ${num(planned)}회 중 돌릴 수 있는 ${num(pulls)}회` : `계획한 ${num(pulls)}회`}</small>
      </h2>
      <ul>
        {known.map((p) => (
          <li key={p.id}>
            <img {...fit(p.art, 40)} alt="" />
            <span className="ro-name">
              <small>{p.title}</small>
              {p.name}
            </span>
            <span className="ro-chance">
              <b>{swaps > 0 ? "확정" : formatChance(atLeastOne(p.rate, pulls))}</b>
              <small>
                {swaps > 0 ? `뽑기로 ${formatChance(atLeastOne(p.rate, pulls))} · 천장 교환` : `1회 ${formatRate(p.rate)} · 평균 ${expectedCount(p.rate, pulls).toFixed(2)}장`}
              </small>
            </span>
          </li>
        ))}
      </ul>
      {all !== null && Number.isFinite(all) && (
        <p className="ro-all">
          {known.length}명 모두 얻을 확률 <b>{formatChance(all)}</b>
          {swaps > 0 && <small>천장 교환 {swaps}장 포함</small>}
        </p>
      )}
      <p className="res-odds-note">
        한 번 뽑을 때 {top} 픽업 확률로 계산한 값입니다. 천장 {CEILING}회마다 픽업 1장을 교환할 수 있어 그만큼은 확정으로 봅니다.
        {tops.length > known.length && " 제공 비율이 아직 없는 픽업은 뺐습니다."}
      </p>
    </div>
  );
}

/** 고른 픽업들을 날짜 순으로 놓고, 픽업마다 계획한 횟수를 다 돌릴 수 있는지 보여준다 */
function Timeline({ chosen, steps, selectedIndex, onSelect }: { chosen: { banner: ViewBanner; pulls: number }[]; steps: PlanStep[]; selectedIndex: number; onSelect: (id: number) => void }) {
  const last = steps[steps.length - 1];
  return (
    <div className="plan-flow">
      <h2 className="res-h">픽업 계획</h2>
      <ol>
        {chosen.map((c, i) => {
          const s = steps[i];
          const status = c.pulls === 0 ? "모으기만" : s.shortPulls > 0 ? `${num(s.shortPulls)}회 부족` : "충분";
          return (
            <li key={c.banner.id}>
              <button type="button" className={`pf-step${i === selectedIndex ? " on" : ""}${s.shortPulls > 0 ? " short" : ""}`} aria-pressed={i === selectedIndex} onClick={() => onSelect(c.banner.id)}>
                <span className="pf-date">{formatMd(c.banner.start)}</span>
                <span className="pf-name">
                  {pickupLabel(c.banner, 1)}
                  <small>
                    {LANE_NAME[c.banner.lane]} · {num(s.pulled)}/{num(c.pulls)}회 · 최대 {num(s.available)}회
                  </small>
                </span>
                <span className="pf-status">{status}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="pf-left">
        마지막 픽업 후 남는 양 <b>{num(last.after.free + last.after.paid)} 쥬얼</b>
        <small>
          육성 티켓 {num(last.after.trainTickets)}장 · 서포트 티켓 {num(last.after.supportTickets)}장
        </small>
      </p>
    </div>
  );
}

function Result({
  target,
  planned,
  today,
  owned,
  teamClass,
  step,
}: {
  target: ViewBanner;
  planned: number;
  today: number;
  owned: number;
  teamClass: TeamClass;
  step: PlanStep;
}) {
  const p = step.plan;
  const b = step.before;
  const spentBefore = p.free + p.paid - (b.free + b.paid);
  const spentTickets = { train: p.trainTickets - b.trainTickets, support: p.supportTickets - b.supportTickets };
  const ticketsAvail = target.paidOnly ? 0 : target.lane === "train" ? b.trainTickets : b.supportTickets;
  const pulls = { total: step.available, fromFree: step.freePulls, fromTickets: ticketsAvail, fromJewels: step.available - step.freePulls - ticketsAvail };
  const ceilingGap = CEILING - pulls.total;
  // 1회 값이 안 되게 남은 쥬얼은 천장까지 더 모을 양에서 뺀다
  const ceilingJewels = ceilingGap * JEWELS_PER_PULL - ((target.paidOnly ? b.paid : b.free + b.paid) % JEWELS_PER_PULL);
  // 계획한 횟수에 쓰는 것. 티켓을 먼저 쓰고 모자란 만큼만 쥬얼을 쓴다
  const jewelCost = (step.pulled - step.fromFree - step.fromTickets) * JEWELS_PER_PULL;
  const costs = [
    step.fromFree > 0 && `무료 뽑기 ${num(step.fromFree)}회`,
    step.fromTickets > 0 && `${LANE_NAME[target.lane]} 티켓 ${num(step.fromTickets)}장`,
    jewelCost > 0 && `쥬얼 ${num(jewelCost)}개`,
  ].filter(Boolean);
  const legend = p.incomes.filter((i) => i.source === "legend");
  const legendFree = legend.reduce((a, i) => a + i.free, 0);
  const legendWins = legend.filter((i) => i.free > 0).length;
  const cmLoh = p.incomes.filter((i) => i.source === "cm" || i.source === "loh");
  const gifts = p.incomes.filter((i) => i.source === "gift" || i.source === "login");
  const events = p.incomes.length - legend.length - cmLoh.length - gifts.length;
  const earned = CRYSTAL_FIELDS.filter((k) => (p.earnedMaterials[k] ?? 0) > 0);
  const shown = CRYSTAL_FIELDS.filter((k) => (p[k] ?? 0) > 0);
  const shardSources = p.incomes.filter((i) => CRYSTAL_FIELDS.some((k) => (i[k] ?? 0) > 0)).length;
  const passShards = (p.earnedMaterials.rainbowShards ?? 0) - p.incomes.reduce((a, i) => a + (i.rainbowShards ?? 0), 0) - p.shopShards;

  const rows: { label: string; note?: string; value: number }[] = [
    { label: "보유 쥬얼", value: owned },
    { label: "데일리 미션", note: `${p.dailyDays}일 × ${DAILY_MISSION_JEWELS}`, value: p.daily },
    ...(p.training !== 0 ? [{ label: "하루 추가 쥬얼", note: `${p.dailyDays}일 × ${num(p.training / Math.max(1, p.dailyDays))}`, value: p.training }] : []),
    { label: "로그인 보너스", note: `${Math.floor(p.days / LOGIN_BONUS.days)}주 × ${LOGIN_BONUS.jewels}`, value: p.login },
    ...(p.monthlyFree + p.monthlyPaid > 0 ? [{ label: "월정액", note: `무료 ${num(p.monthlyFree)} · 유료 ${num(p.monthlyPaid)}`, value: p.monthlyFree + p.monthlyPaid }] : []),
    ...(p.passPeriods > 0 ? [{ label: "시즌 패스", note: `${p.passPeriods}기간`, value: p.passFree + p.passPaid }] : []),
    ...(p.packPaid > 0
      ? [
          {
            label: "흑우팩",
            note: [`${p.packs.reduce((a, s) => a + s.bought, 0)}회`, (() => {
              const won = p.packs.reduce((a, s) => a + s.bought * (packPrice(s) ?? 0), 0);
              return won > 0 ? `${num(won)}원` : "";
            })(), "유료"].filter(Boolean).join(" · "),
            value: p.packPaid,
          },
        ]
      : []),
    { label: "이벤트·미션 보상", note: `${events}건`, value: p.eventFree },
    ...(p.teamWeeks > 0 ? [{ label: "팀 경기장", note: `${p.teamWeeks}주 × ${TEAM_TRIALS_WEEKLY[teamClass]}`, value: p.teamTrials }] : []),
    ...(p.circleMonths > 0 ? [{ label: "서클 월간 보상", note: `${p.circleMonths}개월 × ${num(p.circlePerMonth)}`, value: p.circle }] : []),
    ...(cmLoh.length > 0 ? [{ label: "챔피언스 미팅·리그 오브 히어로즈", note: `${cmLoh.length}회`, value: p.competitionFree - legendFree }] : []),
    ...(legendFree > 0 ? [{ label: "레전드 레이스", note: `상대 ${legendWins}명`, value: legendFree }] : []),
    ...(gifts.length > 0 ? [{ label: "운영 선물·특별 로그인", note: `${gifts.length}건 · 예상치`, value: p.giftFree }] : []),
    ...(spentBefore > 0 ? [{ label: "앞 픽업에서 쓴 쥬얼", value: -spentBefore }] : []),
  ];

  return (
    <>
      <div className="res-target">
        <span className="res-faces">
          {target.pickups.slice(0, 3).map((pk) => (
            <img key={pk.id} {...fit(pk.art, 44)} alt="" />
          ))}
        </span>
        <div>
          {/* 이름 하나가 둘로 쪼개지지 않게 쉼표 단위로만 줄을 바꾼다 */}
          <p className="res-name">
            {pickupLabel(target)
              .split(", ")
              .map((n, i, all) => (
                <Fragment key={n}>
                  <span>{i < all.length - 1 ? `${n},` : n}</span>
                  {i < all.length - 1 && " "}
                </Fragment>
              ))}
          </p>
          <p className="res-when">
            <span className={`tag ${target.lane}`}>{LANE_NAME[target.lane]}</span>
            {target.paidOnly && <span className="tag">유료 쥬얼 전용</span>}
            {formatFull(target.start)} ({weekday(target.start)}) 시작 · {formatPickupDday(target.start, target.end, today)}
          </p>
        </div>
      </div>

      <div className="res-big">
        <p>
          약 <b>{num(b.free + b.paid)}</b> 쥬얼
        </p>
        <p>
          <b>{num(pulls.total)}</b>회
        </p>
      </div>
      <p className="res-how">
        {target.paidOnly
          ? `유료 쥬얼 전용 · 유료 쥬얼 ${num(b.paid)}개로만 계산`
          : `${pulls.fromFree > 0 ? `무료 뽑기 ${num(pulls.fromFree)}회 + ` : ""}${LANE_NAME[target.lane]} 티켓 ${num(pulls.fromTickets)}장 + 쥬얼 ${num(pulls.fromJewels)}회`}
      </p>
      {planned > 0 && (
        <p className={`res-plan${step.shortPulls > 0 ? " short" : ""}`}>
          {step.shortPulls > 0
            ? `계획 ${num(planned)}회 중 ${num(step.pulled)}회 가능 · 쥬얼 ${num(step.shortJewels)}개 부족`
            : `계획 ${num(planned)}회를 돌린 뒤 쥬얼 ${num(step.after.free + step.after.paid)}개 남음`}
          {costs.length > 0 && ` · ${costs.join(" + ")} 사용`}
        </p>
      )}
      <p className="res-ceil">
        {ceilingGap > 0
          ? `천장 ${CEILING}회까지 ${num(ceilingGap)}회 부족 · 쥬얼 ${num(ceilingJewels)}개 더 필요`
          : `천장 ${CEILING}회를 채우고 ${num(-ceilingGap)}회 남음`}
      </p>

      <PickupOdds target={target} pulls={planned > 0 ? step.pulled : pulls.total} planned={planned} />

      <dl className="res-sum">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>
              {r.label}
              {r.note && <small>{r.note}</small>}
            </dt>
            <dd>{r === rows[0] ? num(r.value) : r.value < 0 ? `− ${num(-r.value)}` : `+ ${num(r.value)}`}</dd>
          </div>
        ))}
        <div className="res-total">
          <dt>
            합계 <small>무료 {num(b.free)} · 유료 {num(b.paid)}</small>
          </dt>
          <dd>{num(b.free + b.paid)}</dd>
        </div>
        <div>
          <dt>
            뽑기 티켓
            {(spentTickets.train > 0 || spentTickets.support > 0) && (
              <small>
                앞 픽업에서 육성 {num(spentTickets.train)}장 · 서포트 {num(spentTickets.support)}장 사용
              </small>
            )}
          </dt>
          <dd>
            육성 {num(b.trainTickets)}장 · 서포트 {num(b.supportTickets)}장
          </dd>
        </div>
        {shown.length > 0 && (
          <div>
            <dt>
              한계돌파 재료{" "}
              <small>
                받는 양 {earned.length > 0 ? earned.map((k) => `${CRYSTAL_NAMES[k]} ${num(p.earnedMaterials[k] ?? 0)}`).join(" · ") : "없음"}
                {(() => {
                  const parts = [shardSources > 0 && `보상 ${shardSources}건`, passShards > 0 && `프리미엄 패스 ${num(passShards)}개`, p.shopShards > 0 && `메달 교환 ${p.shopMonths}달치 각 ${num(p.shopShards)}개`].filter(Boolean);
                  return parts.length ? ` (${parts.join(", ")} 포함)` : "";
                })()}
              </small>
            </dt>
            <dd>{shown.map((k) => `${CRYSTAL_NAMES[k]} ${num(p[k] ?? 0)}`).join(" · ")}</dd>
          </div>
        )}
        {p.shopTickets > 0 && (
          <div>
            <dt>
              그중 상점 월간 교환 <small>{p.shopMonths}달 × {num(p.shopTickets / p.shopMonths)}장</small>
            </dt>
            <dd>육성·서포트 각 + {num(p.shopTickets)}장</dd>
          </div>
        )}
      </dl>

      {/* 목록이 길어 기본은 접어 두고, 궁금한 사람만 펼친다 */}
      <details className="res-more">
        <summary className="res-h">
          계산에 넣은 보상 <small>{p.incomes.length + p.packs.length}건</small>
          <Icon name="chevronDown" />
        </summary>
        <ol className="res-route">
          {p.incomes.map((i) => (
            <li key={i.id}>
              <span className="rr-date">{formatMd(i.startKr)}</span>
              <div className="rr-body">
                <p className="rr-name">{rewardNameKo(i.name)}</p>
                <p className="rr-gain">
                  {[i.free > 0 && `쥬얼 ${num(i.free)}`, i.trainTickets > 0 && `육성 ${i.trainTickets}장`, i.supportTickets > 0 && `서포트 ${i.supportTickets}장`, ...CRYSTAL_FIELDS.map((k) => (i[k] ?? 0) > 0 && `${CRYSTAL_NAMES[k]} ${i[k]}개`)]
                    .filter((g): g is string => Boolean(g))
                    .map((g) => (
                      <span key={g}>{g}</span>
                    ))}
                </p>
                <p className="rr-src">{SOURCE_NAME[i.source]}</p>
              </div>
            </li>
          ))}
          {p.packs.map((s) => (
            <li key={s.id}>
              <span className="rr-date">{formatMd(s.startKr)}</span>
              <div className="rr-body">
                <p className="rr-name">
                  {s.sale} {packTitle(s)} × {s.bought}회
                </p>
                <p className="rr-gain">
                  <span>유료 쥬얼 {num(s.jewels * s.bought)}</span>
                  {packPrice(s) !== null && <span>{wonOf(s, s.bought)}</span>}
                </p>
                <p className="rr-src">{s.title ? "유료 선택권 패키지 구매" : "흑우팩 구매"} · 보상 시트 일정, 한국 날짜 예상</p>
              </div>
            </li>
          ))}
          {p.incomes.length + p.packs.length === 0 && <li className="rr-none">이 기간에 시작하는 보상이 없습니다.</li>}
        </ol>
      </details>
      <p className="res-note">신데렐라 그레이 방영 기념 쥬얼 캠페인(한일 동시 진행)은 계산에서 뺐습니다. 참고용 수치라 실제 지급량과 다를 수 있습니다.</p>
    </>
  );
}
