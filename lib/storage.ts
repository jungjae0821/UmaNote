// 이 브라우저의 localStorage 읽기·쓰기. 사생활 보호 모드나 저장 공간이 꽉 차 저장소를 못 쓰면
// 읽기는 대체 값을 주고, 쓰기는 조용히 넘어간다(그 값은 이번 방문 동안만 화면에 남는다).
// 키 이름은 데이터 옮기기(lib/transfer.ts)와 이어져 있으니 바꾸지 않는다.

// 저장소에 쓰지 못한 값. 읽을 때 저장소보다 먼저 보므로, 이번 방문 동안은 쓴 값이 그대로 읽힌다
// (못 쓴 값을 다시 읽으면 예전 값이 나와 "썼다 → 다시 읽음 → 다시 씀"이 끝없이 도는 일을 막는다)
const unsaved = new Map<string, string | null>();

/** 저장된 글자. 없거나 저장소를 못 쓰면 null */
export function readStored(key: string): string | null {
  if (unsaved.has(key)) return unsaved.get(key)!;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 글자를 저장한다. null이면 지운다. 저장소에 쓰지 못했으면 false(값은 이번 방문 동안만 남는다) */
export function writeStored(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    unsaved.delete(key);
    return true;
  } catch {
    unsaved.set(key, value);
    return false;
  }
}

/**
 * 저장된 JSON을 parse로 검사해 돌려준다. 값이 없으면 parse(null)을 부른다.
 * 저장소를 못 쓰거나, JSON이 깨졌거나, parse가 던지면 fallback
 */
export function readStoredJson<T>(key: string, parse: (value: unknown) => T, fallback: T): T {
  try {
    // 저장소 자체를 못 읽으면(getItem이 던지면) fallback. 이번 방문에 못 쓴 값이 있으면 그것
    const raw = unsaved.has(key) ? unsaved.get(key)! : localStorage.getItem(key);
    return parse(raw === null ? null : JSON.parse(raw));
  } catch {
    return fallback;
  }
}

/** JSON으로 저장한다. null이면 지운다. 저장소에 쓰지 못했으면 false */
export function writeStoredJson(key: string, value: unknown): boolean {
  return writeStored(key, value === null ? null : JSON.stringify(value));
}
