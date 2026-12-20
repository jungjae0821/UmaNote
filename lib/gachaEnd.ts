// 일본서버 긴급 점검(2026-12-07~)으로 기간이 늘어날 예정인 가챠. 새 종료일이 발표되기 전까지 종료일을 "미정"으로 보여 준다.
// 값은 점검 전에 안내된 종료 시각이다. 자동 갱신으로 이보다 늦은 종료일이 들어오면 공식 값으로 보고 그 날짜를 쓴다.
/** 긴급 점검 안내 공지(https://umamusume.jp/news/detail?id=3594). 연장 날짜가 이 글에 덧붙을 수 있다 */
export const OUTAGE_NOTICE = 3594;

const jst = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 2, 59, 59) / 1000;

const ANNOUNCED_END = new Map<number, number>([
  [30484, jst(2026, 12, 21)], // 데어링 택트
  [30486, jst(2026, 12, 11)], // 뒤랑달·에어 메사이어
  [30487, jst(2026, 12, 11)], // 단츠 플레임·에어 샤커
  [30488, jst(2027, 1, 4)], // 트윙클 컬렉션
  [30490, jst(2026, 12, 21)], // 오구리 캡 리바이벌
  [50253, jst(2026, 12, 11)], // ★3 확정 크리스마스
  [50255, jst(2027, 1, 4)], // SSR 확정 파워
]);

/** 종료일이 없는 가챠에 들어오는 2038년 같은 자리표시 값은 새 종료일로 보지 않는다 */
const PLACEHOLDER_END = Date.UTC(2035, 0, 1) / 1000;
const HOUR = 3600;

/** 연장이 예고됐지만 새 종료일이 아직 안 들어온 가챠인지. end는 일본서버 종료 시각(초) */
export function isEndUndecided(id: number, end: number): boolean {
  const announced = ANNOUNCED_END.get(id);
  return announced !== undefined && (end <= announced + HOUR || end >= PLACEHOLDER_END);
}

/** 출처마다 종료일이 다를 때: 연장 대상 가챠는 먼저 연장을 반영한 쪽을, 나머지는 우선하는 출처(앞)를 쓴다 */
export function pickEnd(id: number, ...ends: number[]): number {
  return isEndUndecided(id, ends[0]) ? (ends.find((e) => !isEndUndecided(id, e)) ?? ends[0]) : ends[0];
}

/** 화면에 쓰는 종료일 자리. 미정이면 날짜 대신 "미정" */
export const endText = (undecided: boolean | undefined, text: string) => (undecided ? "미정" : text);
