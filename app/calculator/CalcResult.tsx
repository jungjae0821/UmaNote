// 사료계산기 결과: 픽업 계획 흐름, 고른 픽업의 결과·확률·계산에 넣은 보상
import { Fragment } from "react";
import { pickupLabel, type ViewBanner } from "@/lib/bannerView";
import { formatFull, formatPickupDday, formatMd, weekday } from "@/lib/dates";
import { CEILING, DAILY_MISSION_JEWELS, JEWELS_PER_PULL, type Income, type PlanStep } from "@/lib/jewelPlan";
import { LOGIN_BONUS, TEAM_TRIALS_WEEKLY, type TeamClass } from "@/lib/jewelSources";
import { packPrice, packTitle } from "@/lib/calcOptions";
import { Icon } from "@/components/Icon";
import { CRYSTAL_FIELDS, CRYSTAL_NAMES } from "@/lib/rewards";
import { rewardNameKo } from "@/lib/rewardNameKo";
import { allOf, atLeastOne, exchanges, expectedCount, formatChance } from "@/lib/pullOdds";
import { formatRate } from "@/lib/gachaPool";
import { fit } from "@/lib/img";
import { formatCount as num } from "@/lib/format";
import { LANE_NAME, wonOf } from "./labels";

const SOURCE_NAME: Record<Income["source"], string> = {
  story: "스토리 이벤트 보상",
  limited: "기간 한정 미션 · 일본 일정 +476일로 예상",
  cm: "챔피언스 미팅 결승",
  legend: "레전드 레이스 첫 1착",
  loh: "리그 오브 히어로즈 랭크",
  gift: "운영 선물 · 일본 공지 +476일로 예상",
  login: "특별 로그인 보너스 · 일본 공지 +476일로 예상",
};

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
export function Timeline({ chosen, steps, selectedIndex, onSelect }: { chosen: { banner: ViewBanner; pulls: number }[]; steps: PlanStep[]; selectedIndex: number; onSelect: (id: number) => void }) {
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

export function Result({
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
