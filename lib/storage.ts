// 이 브라우저의 localStorage 읽기·쓰기. 사생활 보호 모드나 저장 공간이 꽉 차 저장소를 못 쓰면
// 읽기는 대체 값을 주고, 쓰기는 조용히 넘어간다(그 값은 이번 방문 동안만 화면에 남는다).
// 키 이름은 데이터 옮기기(lib/transfer.ts)와 이어져 있으니 바꾸지 않는다.

/** 저장된 글자. 없거나 저장소를 못 쓰면 null */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 글자를 저장한다. null이면 지운다 */
export function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 저장소를 못 쓰면 이번 방문 동안만 남는다
  }
}

/**
 * 저장된 JSON을 parse로 검사해 돌려준다. 값이 없으면 parse(null)을 부른다.
 * 저장소를 못 쓰거나, JSON이 깨졌거나, parse가 던지면 fallback
 */
export function readStoredJson<T>(key: string, parse: (value: unknown) => T, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return parse(raw === null ? null : JSON.parse(raw));
  } catch {
    return fallback;
  }
}

/** JSON으로 저장한다. null이면 지운다 */
export function writeStoredJson(key: string, value: unknown): void {
  writeStored(key, value === null ? null : JSON.stringify(value));
}
