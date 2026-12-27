"use client";

// 브라우저 시계 대신 서버 시각으로 흘러가는 시계. 기기 시계가 틀리거나 도중에 바뀌어도 화면 판정이 서버(한국 시간)와 같게 한다.
// /api/now로 서버 시각을 한 번 받고, 그 뒤로는 기기 시계와 무관한 performance.now()로 흐른 시간만 더한다.
// 절전에서 깨어나면 performance.now()가 멈춰 있었을 수 있어 화면이 다시 보일 때 새로 맞춘다.

/** 맞춘 순간의 서버 시각(ms)과 그때의 performance.now() */
let anchor: { server: number; perf: number } | null = null;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function sync(): Promise<void> {
  pending ??= (async () => {
    try {
      const sent = performance.now();
      const res = await fetch("/api/now", { cache: "no-store" });
      const received = performance.now();
      if (!res.ok) return;
      const { now } = (await res.json()) as { now: number };
      if (typeof now !== "number" || !Number.isFinite(now)) return;
      // 응답이 오가는 시간의 절반만큼 서버 시각이 앞서 있다
      anchor = { server: now + (received - sent) / 2, perf: received };
      listeners.forEach((l) => l());
    } catch {
      // 다음에 다시 시도한다. 그때까지는 서버가 그린 값을 쓴다
    } finally {
      pending = null;
    }
  })();
  return pending;
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void sync();
  });
}

/** 서버 기준 지금 시각(ms). 아직 맞추지 못했으면 null */
export function serverNowMs(): number | null {
  return anchor && anchor.server + (performance.now() - anchor.perf);
}

/** 서버 시각을 맞추고, 맞출 때마다 알린다. 이미 맞췄으면 바로 알린다. 해제 함수를 돌려준다 */
export function onServerClock(listener: () => void): () => void {
  listeners.add(listener);
  if (anchor) listener();
  else void sync();
  return () => listeners.delete(listener);
}

/** 맞추지 못한 채면 다시 시도한다 (1분마다 부른다) */
export function retryServerClock(): void {
  if (!anchor) void sync();
}
