// 사료계산기 입력 칸 (숫자·음수 허용 숫자·고르기)
import { useState, type ReactNode } from "react";
import { TRAINING_PER_DAY_MAX } from "@/lib/jewels";
import { formatCount as num } from "@/lib/format";

/** 게임에서 실제로 가질 수 있는 양보다 넉넉한 상한. 숫자를 잘못 눌러 결과가 터무니없이 커지는 것을 막는다 */
const MAX_COUNT = 9_999_999;

function toCount(value: string): number {
  // 아주 긴 숫자를 붙여 넣으면 Infinity가 되므로 NaN만 0으로 보고 나머지는 상한으로 자른다
  const n = Math.floor(Number(value.replace(/[^\d]/g, "")));
  return Number.isNaN(n) ? 0 : Math.min(n, MAX_COUNT);
}

export function NumberField({ id, label, unit, value, onChange }: { id: string; label: string; unit: string; value: number; onChange: (n: number) => void }) {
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
export function SignedField({ id, label, unit, value, onChange }: { id: string; label: string; unit: string; value: number; onChange: (n: number) => void }) {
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

export function SelectField({ id, label, value, options, onChange }: { id: string; label: ReactNode; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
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
