"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { BgmTrack } from "./bgmTracks";
import { afterLoad } from "./afterLoad";
import { readStored, writeStored } from "./storage";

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

// 배경음악 음소거. 기본은 소리를 내고, 끄면 이 기기에 기억해 다음에 들어와도 꺼 둔다
const MUTED_KEY = "bgm-muted";
const muteListeners = new Set<() => void>();
let muted: boolean | null = null;

export function isBgmMuted() {
  if (muted === null) muted = readStored(MUTED_KEY) === "1";
  return muted;
}

// 버튼을 누른 그 순간에 듣는 쪽이 곧바로 소리를 다시 깨워야 iOS가 막지 않으니 리스너를 동기로 부른다
export function setBgmMuted(next: boolean) {
  muted = next;
  writeStored(MUTED_KEY, next ? "1" : null);
  muteListeners.forEach((l) => l());
}

export function onBgmMuted(listener: () => void) {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

export function useBgmMuted() {
  return useSyncExternalStore(onBgmMuted, isBgmMuted, () => false);
}

// 받은 파일과 디코드한 소리를 화면끼리 나눠 쓴다. 링크에 올려놓았을 때 미리 받아 두면 들어가자마자 튼다
const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const decoded = new Map<string, Promise<AudioBuffer | null>>();
let decoder: OfflineAudioContext | null = null;

export function fetchBgm(src: string) {
  let p = bytes.get(src);
  if (!p) {
    p = fetch(src)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
    bytes.set(src, p);
    // 잠깐 못 받았으면 기억하지 않고 다음에 다시 받는다
    void p.then((b) => {
      if (!b && bytes.get(src) === p) bytes.delete(src);
    });
  }
  return p;
}

function decoderContext() {
  if (!decoder) {
    // mp3 80kbps는 16kHz 위를 거의 담지 않아 32kHz로 디코드해도 들리는 차이 없이 메모리를 아낀다
    try {
      decoder = new OfflineAudioContext(2, 1, 32000);
    } catch {
      decoder = new OfflineAudioContext(2, 1, 44100);
    }
  }
  return decoder;
}

export function decodeBgm(src: string) {
  clearTimeout(releaseTimer);
  let p = decoded.get(src);
  if (!p) {
    // decodeAudioData는 넘긴 버퍼를 비워 버리니 복사본을 넘긴다
    p = fetchBgm(src)
      .then((b) => (b ? decoderContext().decodeAudioData(b.slice(0)) : null))
      .catch(() => null);
    decoded.set(src, p);
    void p.then((a) => {
      if (!a && decoded.get(src) === p) decoded.delete(src);
    });
  }
  return p;
}

/**
 * 디코드한 소리는 메모리를 많이 쓰니 배경음악이 꺼질 때 버린다. 받은 파일은 남겨 둔다.
 * 다시 그리면서 곧바로 다시 트는 경우 디코드를 되풀이하지 않게 잠깐 기다렸다 버린다
 */
let releaseTimer: ReturnType<typeof setTimeout> | undefined;
export function releaseBgm() {
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => decoded.clear(), 1000);
}

/** 곧 틀 곡을 첫 화면을 다 받은 뒤 미리 디코드해 둔다 */
export function useBgmWarm(track: BgmTrack | null) {
  useEffect(() => {
    if (track) return afterLoad(() => void decodeBgm(track.src));
  }, [track]);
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
