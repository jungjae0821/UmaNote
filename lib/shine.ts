import type { CSSProperties } from "react";

/** 빛 쓸기(.shine)가 여러 개 있을 때 한꺼번에 번쩍이지 않도록 순번에 따라 시작을 엇갈린다 */
export function shineDelay(n: number): CSSProperties {
  return { "--shine-delay": `${(n % 5) * 0.9}s` } as CSSProperties;
}
