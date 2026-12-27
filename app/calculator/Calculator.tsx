"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { pickupLabel, type ViewBanner } from "@/lib/bannerView";
import { formatFull, formatPickupDday, formatMd, formatMdTime, showEstimate } from "@/lib/dates";
import { useNow, useToday } from "@/lib/useToday";
import { DAILY_MISSION_JEWELS, jewelPackVisible, MONTHLY, planTargets, SHOP_MONTHLY, TRAINING_PASS, type Income, type JewelPackSale, type PassPlan } from "@/lib/jewelPlan";
import {
  competitionIncomes,
  giftIncomes,
  LEGEND_RACE_FIRST_WIN,
  LEGEND_RUNS_PER_DAY,
  LOH_RANKS,
  lohJewels,
  TEAM_TRIALS_WEEKLY,
  type CmLeague,
  type CmResult,
  type Scheduled,
  type TeamClass,
} from "@/lib/jewelSources";
import { CIRCLE_RANKS, packPrice, type CircleRank } from "@/lib/calcOptions";
import { Icon } from "@/components/Icon";
import { currentJewels, DEFAULT_PLAN_PULLS, EMPTY_CALC, readCalc, readJewels, settleJewels, writeCalc, writeJewels, writeSummary, type CalcInput, type Jewels, type SavedJewels } from "@/lib/jewels";
import { DAILY_RESET_HOUR, dailyDoneToday, dailyJewels, gameDay } from "@/lib/dailyReset";
import { useWishlist } from "@/lib/useWishlist";
import { PickupPicker } from "./PickupPicker";
import { fit } from "@/lib/img";
import { formatCount as num } from "@/lib/format";
import { LANE_NAME, wonOf } from "./labels";
import { NumberField, SelectField, SignedField } from "./fields";
import { Result, Timeline } from "./CalcResult";
import { serverNowMs } from "@/lib/serverClock";

const preciseNow = () => serverNowMs() ?? Date.now();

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

const GIFT_INCOMES = giftIncomes();

type Props = { today: number; targets: ViewBanner[]; incomes: Income[]; schedule: Scheduled[]; packs: JewelPackSale[] };

export function Calculator({ today: serverToday, targets: allTargets, incomes, schedule, packs: allPacks }: Props) {
  const [form, setForm] = useState<CalcInput>(EMPTY_CALC);
  // 입력의 최신값. 저장은 상태 업데이트 함수 밖에서 한 번만 하려고 따로 들고 있는다
  const formRef = useRef<CalcInput>(EMPTY_CALC);
  // 보유 쥬얼은 입력한 값과 입력 시각으로 저장하고, 화면에는 그 뒤 일일 초기화만큼 데일리를 더한 값을 보여준다
  const [saved, setSaved] = useState<SavedJewels | null>(null);
  const [now, setNow] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const today = useToday(serverToday);
  const serverNow = useNow();
  // 저장값 읽기와 ?add= 처리는 처음 열 때 한 번만 하므로, 그때의 목록과 날짜를 붙잡아 둔다
  const [initial] = useState(() => ({ allTargets, serverToday }));

  useEffect(() => {
    let calc = readCalc();
    // 미래시·홈에서 "계산하기"로 넘어오면 /calculator?add=<배너 ID>의 픽업을 계획에 넣고 그 픽업을 보여 준다
    const params = new URLSearchParams(window.location.search);
    const add = Number(params.get("add"));
    if (params.has("add")) {
      const target = initial.allTargets.find((g) => g.id === add && g.end >= initial.serverToday);
      if (target && !calc.plans.some((pp) => pp.id === add)) {
        calc = { ...calc, plans: [...calc.plans, { id: add, pulls: DEFAULT_PLAN_PULLS }] };
        writeCalc(calc);
      }
      if (target) setSelectedId(add);
      params.delete("add");
      const qs = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
    }
    formRef.current = calc;
    setForm(calc);
    setSaved(readJewels());
    setNow(Date.now());
    setLoaded(true);
    // 열어 둔 채 05:00을 넘겨도 데일리가 더해지게 1분마다 시각을 갱신한다
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [initial]);

  // 쥬얼 누적·데일리 판정도 날짜 계산(planToday)과 같은 시계를 쓴다. 서버 시각을 받기 전에만 기기 시계.
  // 화면 표시는 1분마다 바뀌는 값으로 충분하지만, 저장하는 입력 시각은 05:00 경계에서 어긋나지 않게 초 단위 서버 시각을 쓴다
  const clock = serverNow !== null ? serverNow * 1000 : now;
  const owned = saved ? currentJewels(saved, form, clock) : { paid: 0, free: 0, accrual: { days: 0, jewels: 0 }, circle: { months: 0, jewels: 0 } };
  // 입력한 게임 날짜 안이면 오늘 데일리는 입력값에 들어 있으므로 앞으로 받을 몫에서 뺀다
  const todayDailyDone = saved !== null && clock > 0 && dailyDoneToday(saved.savedAt, clock);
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
    // 월정액이나 서클 랭크를 바꾸면 더하는 양이 달라지므로, 지금까지 더한 값을 먼저 확정해 둔다
    const rateChanged = ("monthly" in patch && patch.monthly !== form.monthly) || ("circleRank" in patch && patch.circleRank !== form.circleRank);
    if (rateChanged && saved) settle(saved);
    const next = { ...formRef.current, ...patch };
    formRef.current = next;
    writeCalc(next);
    setForm(next);
  }

  function settle(from: SavedJewels, patch: Partial<Jewels> = {}) {
    const s = settleJewels(from, form, preciseNow());
    setSaved(writeJewels({ ...s, ...patch }, s.savedAt));
  }

  function updateJewels(patch: Partial<Jewels>) {
    // 유료 쥬얼만 고치면 무료 쥬얼의 입력 시각은 그대로라, 오늘 데일리를 받은 것으로 보지 않는다
    if (saved && patch.free === undefined) return settle(saved, patch);
    setSaved(writeJewels({ paid: owned.paid, free: owned.free, ...patch }, preciseNow()));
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
                      <span className="plan-when">
                        {formatFull(c.banner.start)} · {formatPickupDday(c.banner.start, c.banner.end, today)}
                      </span>
                      {showEstimate(c.banner.estimated, c.banner.start) && <span className="tag">날짜 예상</span>}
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
