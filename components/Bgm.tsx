"use client";

import { useEffect } from "react";
import { onBgmOverride } from "@/lib/bgm";
import type { BgmTrack } from "@/lib/bgmTracks";

/** 곡을 바꿀 때 서로 겹쳐 넘기는 시간 (초) */
const FADE = 0.3;

type Playing = { track: BgmTrack; node: AudioBufferSourceNode; gain: GainNode; startedAt: number; offset: number };

/**
 * 화면에 머무는 동안 반복 재생하는 배경음악. Web Audio의 loopStart·loopEnd로 반복 구간을 샘플 단위로 잇는다.
 * 브라우저가 소리 자동재생을 막으면 첫 클릭·키 입력 때 시작한다.
 * useBgmOverride로 다른 곡을 요청하면 잠시 그 곡을 처음부터 틀고, 요청이 풀리면 원래 곡을 멈춘 곳부터 잇는다.
 * preload: 나중에 요청될 곡. 파일만 미리 받아 두고 디코드는 처음 틀 때 한다 (디코드한 소리는 메모리를 많이 쓴다)
 */
export function Bgm({ track, preload = [], volume = 0.35 }: { track: BgmTrack; preload?: BgmTrack[]; volume?: number }) {
  useEffect(() => {
    let ctx: AudioContext;
    try {
      // mp3 80kbps는 16kHz 위를 거의 담지 않아 32kHz로 디코드해도 들리는 차이 없이 메모리를 아낀다
      ctx = new AudioContext({ sampleRate: 32000 });
    } catch {
      try {
        ctx = new AudioContext();
      } catch {
        return;
      }
    }
    const master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);

    const bytes = new Map<string, Promise<ArrayBuffer | null>>();
    const decoded = new Map<string, Promise<AudioBuffer | null>>();
    const fetchBytes = (src: string) => {
      let p = bytes.get(src);
      if (!p) {
        p = fetch(src)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null);
        bytes.set(src, p);
      }
      return p;
    };
    const load = (src: string) => {
      let p = decoded.get(src);
      if (!p) {
        p = fetchBytes(src)
          .then((b) => (b ? ctx.decodeAudioData(b) : null))
          .catch(() => null);
        decoded.set(src, p);
      }
      return p;
    };

    let disposed = false;
    let token = 0;
    let playing: Playing | null = null;
    let mainAt = 0;

    const position = (p: Playing) => {
      const t = p.offset + ctx.currentTime - p.startedAt;
      const { loopStart, loopEnd } = p.track;
      return t < loopEnd ? t : loopStart + ((t - loopStart) % (loopEnd - loopStart));
    };

    function stop() {
      if (!playing) return;
      const p = playing;
      playing = null;
      if (p.track.src === track.src) mainAt = position(p);
      const now = ctx.currentTime;
      p.gain.gain.cancelScheduledValues(now);
      p.gain.gain.setValueAtTime(p.gain.gain.value, now);
      p.gain.gain.linearRampToValueAtTime(0, now + FADE);
      p.node.stop(now + FADE);
    }

    async function play(t: BgmTrack, from: number) {
      stop();
      const my = ++token;
      const buf = await load(t.src);
      if (!buf || disposed || my !== token) return;
      const node = ctx.createBufferSource();
      node.buffer = buf;
      node.loop = true;
      node.loopStart = t.loopStart;
      node.loopEnd = t.loopEnd;
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + FADE);
      node.connect(gain).connect(master);
      node.start(now, from);
      playing = { track: t, node, gain, startedAt: now, offset: from };
    }

    // 자동재생이 막혀 멈춰 있으면 첫 입력 때 깨운다
    const events = ["pointerdown", "keydown", "touchend"] as const;
    const listen = (on: boolean) =>
      events.forEach((e) =>
        on ? window.addEventListener(e, wake, { capture: true }) : window.removeEventListener(e, wake, { capture: true }),
      );
    function wake() {
      if (!document.hidden && ctx.state === "suspended") void ctx.resume().catch(() => {});
    }
    ctx.onstatechange = () => listen(ctx.state !== "running" && !disposed);
    // 다른 탭으로 가면 멈추고, 돌아오면 이어서 튼다
    const onVisible = () => {
      if (document.hidden) void ctx.suspend().catch(() => {});
      else wake();
    };

    const offOverride = onBgmOverride((next) => void (next ? play(next, 0) : play(track, mainAt)));

    listen(true);
    wake();
    document.addEventListener("visibilitychange", onVisible);
    void play(track, 0).then(() => preload.forEach((t) => void fetchBytes(t.src)));

    return () => {
      disposed = true;
      listen(false);
      offOverride();
      document.removeEventListener("visibilitychange", onVisible);
      void ctx.close().catch(() => {});
    };
    // preload는 배열이라 매번 새로 만들어져도 다시 시작하지 않게 src만 본다
  }, [track.src, volume, preload.map((t) => t.src).join()]);

  return null;
}
