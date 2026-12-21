// 카드 상세의 능력치·적성·스킬(육성)과 효과·스킬(서포트) 구역
import { SkillCard } from "@/components/SkillCard";
import { statArt } from "@/lib/art";
import type { Effect, Skill, SupportDetail, TrainDetail } from "@/lib/cardDetail";

const STATS = ["스피드", "스태미나", "파워", "근성", "지능"];
const APTITUDE_GROUPS = [
  { title: "경기장", items: [[0, "잔디"], [1, "더트"]] },
  { title: "거리", items: [[2, "단거리"], [3, "마일"], [4, "중거리"], [5, "장거리"]] },
  { title: "각질", items: [[6, "도주"], [7, "선행"], [8, "선입"], [9, "추입"]] },
] as const;

function SkillList({
  skills,
  label,
  evolutions,
}: {
  skills: Skill[];
  label?: (i: number) => string;
  /** 진화 전 스킬 ID → 진화 스킬. 있으면 진화 전 스킬 바로 아래에 붙인다 */
  evolutions?: Record<number, Skill[]>;
}) {
  if (skills.length === 0) return <p className="sk-none">없음</p>;
  return (
    <ul className="sk-list">
      {skills.map((s, i) => {
        const evos = evolutions?.[s.id] ?? [];
        return (
          <li key={`${s.id}-${i}`} className="sk-item">
            <SkillCard s={s} tag={label?.(i)} />
            {evos.length > 0 && (
              <ul className="sk-evos" aria-label={`${s.name} 진화 스킬`}>
                {evos.map((e) => (
                  <li key={e.id}>
                    <SkillCard s={e} tag="진화" evolved />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SkillGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="sk-group">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function StatHead() {
  return (
    <tr>
      <th />
      {STATS.map((name, i) => (
        <th key={name} scope="col">
          <span className="stype" role="img" aria-label={name} title={name} style={{ backgroundImage: `url(${statArt(i)})` }} />
          <span className="cd-stat-name">{name}</span>
        </th>
      ))}
    </tr>
  );
}

export function TrainSections({ d }: { d: TrainDetail }) {
  const hasUpgrade = d.unique.length > 1;
  return (
    <>
      <section>
        <h2 className="section-title">기본 능력치</h2>
        <div className="panel glass cd-scroll">
          <table className="cd-stats">
            <thead>
              <StatHead />
            </thead>
            <tbody>
              {d.stats.map((row) => (
                <tr key={row.star}>
                  <th scope="row">★{row.star}</th>
                  {row.values.map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
              <tr className="cd-growth">
                <th scope="row">성장률</th>
                {d.growth.map((v, i) => (
                  <td key={i}>{v > 0 ? `+${v}%` : "–"}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 className="section-title">적성</h2>
        <div className="panel glass cd-apt">
          {APTITUDE_GROUPS.map((g) => (
            <div key={g.title} className="cd-apt-row">
              <span className="cd-apt-title">{g.title}</span>
              <ul>
                {g.items.map(([i, name]) => {
                  const grade = d.aptitude[i] ?? "–";
                  return (
                    <li key={name}>
                      {name}
                      <b className={`grade grade-${grade.toLowerCase()}`}>{grade}</b>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="section-title">스킬</h2>
        <div className="panel glass sk-panel">
          <SkillGroup title="고유 스킬">
            <SkillList skills={d.unique} label={hasUpgrade ? (i) => (i === 0 ? "★1~2" : "★3 이상") : undefined} />
          </SkillGroup>
          <SkillGroup title="초기 스킬">
            <SkillList skills={d.innate} evolutions={d.evolutions} />
          </SkillGroup>
          <SkillGroup title="각성 스킬">
            <SkillList skills={d.awakening} label={(i) => `Lv${i + 2}`} evolutions={d.evolutions} />
          </SkillGroup>
          <SkillGroup title="이벤트에서 얻는 스킬">
            <SkillList skills={d.event} evolutions={d.evolutions} />
          </SkillGroup>
        </div>
      </section>
    </>
  );
}

function EffectList({ effects }: { effects: Effect[] }) {
  return (
    <dl className="cd-effects">
      {effects.map((e) => (
        <div key={e.name}>
          <dt>{e.name}</dt>
          <dd>{e.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SupportSections({ d }: { d: SupportDetail }) {
  const u = d.unique;
  return (
    <>
      <section>
        <h2 className="section-title">
          서포트 효과 <span className="tag">Lv{d.maxLevel} 기준</span>
        </h2>
        <div className="panel glass">
          <EffectList effects={d.effects} />
        </div>
      </section>
      {u && u.effects.length > 0 && (
        <section>
          <h2 className="section-title">
            고유 효과 {u.level > 1 && <span className="tag">Lv{u.level}부터</span>}
          </h2>
          <div className="panel glass">
            <EffectList effects={u.effects} />
            {u.hasConditional && <p className="cd-note">이 밖에 조건을 만족하면 발동하는 효과가 있습니다.</p>}
          </div>
        </section>
      )}
      <section>
        <h2 className="section-title">주는 스킬</h2>
        <div className="panel glass sk-panel">
          <SkillGroup title="힌트 스킬">
            <SkillList skills={d.hintSkills} />
          </SkillGroup>
          <SkillGroup title="이벤트에서 얻는 스킬">
            <SkillList skills={d.eventSkills} />
          </SkillGroup>
        </div>
      </section>
    </>
  );
}
