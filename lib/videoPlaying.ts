"use client";

import { useSyncExternalStore } from "react";

/**
 * 지금 화면에서 재생 중인 유튜브 플레이어 수. 영상이 도는 동안에는 눈 캔버스·배너 자동 넘김처럼
 * 화면을 계속 다시 그리는 장식을 멈춰, 영상 재생과 그리기 일을 나눠 쓰지 않게 한다
 */
const playing = new Set<symbol>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());

/** 플레이어 하나를 재생 중으로 표시하거나 푼다 */
export function setVideoPlaying(key: symbol, on: boolean) {
  if (on === playing.has(key)) return;
  if (on) playing.add(key);
  else playing.delete(key);
  notify();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** 재생 중인 영상이 하나라도 있는가 */
export function useVideoPlaying(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => playing.size > 0,
    () => false,
  );
}
