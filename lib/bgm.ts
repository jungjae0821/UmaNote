"use client";

import { useEffect } from "react";
import type { BgmTrack } from "./bgmTracks";

// 화면 일부가 잠시 다른 배경음악을 요청한다. 가장 나중의 요청이 이기고, 모두 풀리면 원래 곡으로 돌아간다
type Listener = (track: BgmTrack | null) => void;

const claims = new Map<number, BgmTrack>();
const listeners = new Set<Listener>();
let seq = 0;
let current: BgmTrack | null = null;
let scheduled = false;

// 다시 그리면서 풀었다가 곧바로 같은 곡을 다시 요청하는 경우는 한 번에 모아 처리해 곡이 처음부터 다시 시작하지 않게 한다
function flush() {
  scheduled = false;
  const next = [...claims.values()].at(-1) ?? null;
  if (next?.src === current?.src) return;
  current = next;
  listeners.forEach((l) => l(next));
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(flush);
}

export function onBgmOverride(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 이 컴포넌트가 떠 있는 동안 track을 배경음악으로 튼다. null이면 요청하지 않는다 */
export function useBgmOverride(track: BgmTrack | null) {
  useEffect(() => {
    if (!track) return;
    const id = ++seq;
    claims.set(id, track);
    schedule();
    return () => {
      claims.delete(id);
      schedule();
    };
  }, [track]);
}
