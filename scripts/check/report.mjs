// 점검 결과를 모은다. 실패는 종류를 나눠 적어, 고칠 것과 기다릴 것을 가린다.
// network: 접속 장애(코드를 고칠 일이 아님) / format: 자료 형식·건수 이상 / page: 화면 오류 / ops: 서버 운영 문제(알리기만 함)
export const isNetwork = (text) =>
  /fetch failed|ETIMEDOUT|ECONN|ENOTFOUND|EAI_AGAIN|UND_ERR|socket|aborted|TimeoutError|terminated|\b(408|425|429|5\d\d)\b|curl: \((6|7|18|28|35|52|56)\)/i.test(text);

export function createReport() {
  const checks = [];
  return {
    checks,
    ok(group, name, detail = "") {
      checks.push({ ok: true, group, name, detail });
      console.log(`ok   [${group}] ${name}${detail ? ` — ${detail}` : ""}`);
    },
    fail(group, name, detail, kind) {
      const text = String(detail);
      const k = kind ?? (isNetwork(text) ? "network" : "format");
      checks.push({ ok: false, group, name, detail: text.slice(0, 1500), kind: k });
      console.log(`FAIL [${group}] (${k}) ${name} — ${text.slice(0, 400)}`);
    },
  };
}

export const errorText = (e) => `${e?.message ?? e}${e?.cause ? ` (${e.cause.code ?? e.cause.message})` : ""}`;

/** 동시에 n개씩 처리한다 */
export async function pool(items, n, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: n }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}
