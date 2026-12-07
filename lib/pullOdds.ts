// 사료계산기 결과의 "픽업이 나올 확률". 외부 호출 없이 숫자만 다룬다.
// 확률(rate)은 배너 자료와 같은 0.0001% 단위다 (7500 = 0.75%).

const RATE_UNIT = 1_000_000;
/** 모두 얻을 확률을 셀 때 다루는 픽업 수 상한. 부분집합을 전부 세므로 2^n번 계산한다 */
const MAX_TARGETS = 8;

const clamp01 = (p: number) => Math.min(1, Math.max(0, p));

/** 한 번 뽑을 때 확률이 rate인 카드가 pulls회 안에 1장 이상 나올 확률 */
export function atLeastOne(rate: number, pulls: number): number {
  if (rate <= 0 || pulls <= 0) return 0;
  return clamp01(1 - Math.pow(1 - rate / RATE_UNIT, pulls));
}

/** pulls회 동안 이 카드가 나오는 평균 장수 */
export function expectedCount(rate: number, pulls: number): number {
  return rate <= 0 || pulls <= 0 ? 0 : (rate / RATE_UNIT) * pulls;
}

/** pulls회를 돌려 천장 포인트로 교환할 수 있는 장 수 */
export function exchanges(pulls: number, ceiling: number): number {
  return ceiling > 0 && pulls > 0 ? Math.floor(pulls / ceiling) : 0;
}

/**
 * rates의 카드를 모두 얻을 확률. 뽑기에서 못 얻은 카드가 swaps장 이하이면 천장 교환으로 채운다고 본다.
 * 한 번 뽑을 때 한 장만 나오므로 카드끼리 독립이 아니다: 부분집합 T의 카드가 하나도 안 나올 확률 (1 − ΣT)^n으로
 * 포함·배제를 써서 "정확히 M장이 빠질 확률"을 구한다
 */
export function allOf(rates: number[], pulls: number, swaps = 0): number {
  const ps = rates.map((r) => Math.max(0, r) / RATE_UNIT);
  const k = ps.length;
  if (k === 0) return 0;
  if (swaps >= k) return 1;
  if (pulls <= 0) return 0;
  if (k > MAX_TARGETS) return NaN;

  const size = 1 << k;
  // none[T] = T의 카드가 하나도 안 나올 확률
  const none = new Array<number>(size);
  const bits = new Array<number>(size);
  for (let t = 0; t < size; t++) {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < k; i++) {
      if (t & (1 << i)) {
        sum += ps[i];
        n++;
      }
    }
    none[t] = Math.pow(Math.max(0, 1 - sum), pulls);
    bits[t] = n;
  }

  let ok = 0;
  for (let m = 0; m < size; m++) {
    if (bits[m] > swaps) continue;
    // 정확히 m만 빠질 확률 = Σ_{T ⊇ m} (−1)^{|T|−|m|} none[T]
    let exact = 0;
    const rest = (size - 1) & ~m;
    for (let s = rest; ; s = (s - 1) & rest) {
      const t = m | s;
      exact += (bits[t] - bits[m]) % 2 === 0 ? none[t] : -none[t];
      if (s === 0) break;
    }
    ok += exact;
  }
  return clamp01(ok);
}

/** 0.4567 → "45.7%". 끝자리 반올림으로 100%·0%가 되어 확정·불가로 읽히지 않게 한다 */
export function formatChance(p: number): string {
  if (!Number.isFinite(p)) return "-";
  if (p >= 1) return "100%";
  if (p <= 0) return "0%";
  if (p >= 0.9995) return "99.9% 이상";
  if (p < 0.0005) return "0.1% 미만";
  return `${(p * 100).toFixed(1)}%`;
}
