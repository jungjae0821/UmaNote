import type { Skill } from "@/lib/cardDetail";
import { SkillIcon } from "./SkillIcon";
import "./SkillCard.css";

/** 설명 끝의 발동 조건(＜작전・선행＞)은 줄 끝에서 ＜만 남고 갈라지지 않게 한 덩어리로 묶는다 */
function splitCondition(desc: string): [string, string | null] {
  const m = desc.match(/^([\s\S]*?)\s*(＜[^＜＞]*＞)\s*$/);
  return m ? [m[1], m[2]] : [desc, null];
}

/** 스킬 하나: 아이콘, 이름, 설명. 바탕색으로 등급을 나눈다 */
export function SkillCard({ s, tag, evolved }: { s: Skill; tag?: string; evolved?: boolean }) {
  const [body, cond] = s.desc ? splitCondition(s.desc) : ["", null];
  const tone = evolved ? "sk-evo" : s.rarity >= 3 ? "sk-unique" : s.rarity === 2 ? "sk-gold" : "";
  return (
    <div className={`sk ${tone}`}>
      <SkillIcon src={s.icon} />
      <div className="sk-main">
        <p className="sk-name">
          {tag && <span className="tag">{tag}</span>}
          <b lang={s.untranslated ? "ja" : undefined}>{s.name}</b>
        </p>
        {s.desc && (
          <p className="sk-desc" lang={s.untranslated ? "ja" : undefined}>
            {body}
            {cond && (
              <>
                {" "}
                <span className="sk-cond">{cond}</span>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
