// 동기화 스크립트가 같이 쓰는 도구. 외부 요청은 시간 제한을 두고, 결과 파일은 다 쓴 뒤에 바꿔 넣는다.
import fs from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);

/** 저장소 루트 기준 경로. 어느 폴더에서 실행해도 같은 파일을 가리킨다 */
export const repoPath = (rel) => new URL(rel, ROOT);

/**
 * 임시 파일에 다 쓴 뒤 이름을 바꿔 넣는다. 쓰다가 멈춰도 반쯤 쓴 JSON이 남지 않는다
 * (같은 폴더 안의 rename은 한 번에 바뀐다)
 */
export async function writeAtomic(rel, text) {
  const target = repoPath(rel);
  const tmp = new URL(`${target.pathname.split("/").pop()}.tmp-${process.pid}`, target);
  await fs.writeFile(tmp, text);
  try {
    await fs.rename(tmp, target);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

/** 시간 제한(기본 30초)을 둔 fetch. 실패하면 한 번 더 시도한다. 응답이 2xx가 아니면 던진다 */
export async function fetchOk(url, { timeoutMs = 30_000, retries = 1, ...init } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r;
    } catch (err) {
      if (attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
