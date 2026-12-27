"use client";

import { useEffect } from "react";
import { afterLoad } from "@/lib/afterLoad";
import { decodeBgm, isBgmMuted, onBgmMuted, onBgmOverride, releaseBgm } from "@/lib/bgm";
import type { BgmTrack } from "@/lib/bgmTracks";

/** 곡을 바꿀 때 서로 겹쳐 넘기는 시간 (초) */
const FADE = 0.3;

// 파일 앞의 무음 구간. 처음부터 틀 때 이만큼 건너뛰어야 곧바로 소리가 난다
const silence = new WeakMap<AudioBuffer, number>();
function leadingSilence(buf: AudioBuffer) {
  let s = silence.get(buf);
  if (s === undefined) {
    let first = buf.length;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < first; i++) {
        if (Math.abs(d[i]) > 0.01) {
          first = i;
          break;
        }
      }
    }
    s = Math.max(0, first / buf.sampleRate - 0.005);
    silence.set(buf, s);
  }
  return s;
}

type Playing = { track: BgmTrack; node: AudioBufferSourceNode; gain: GainNode; startedAt: number; offset: number };

/**
 * 홈 화면 앱(특히 iOS)은 배너를 바꿀 때 페이지를 통째로 다시 여는 일이 있어 곡이 처음부터 다시 나온다.
 * 듣던 위치를 적어 두고, 곧바로 다시 열리면 그 자리부터 잇는다. 다른 메뉴로 나가면 지워서 다음엔 처음부터 튼다
 */
const RESUME_KEY = "bgm-resume";
const RESUME_WITHIN_MS = 15_000;
type Resume = { src: string; at: number; savedAt: number };

function readResume(t: BgmTrack) {
  try {
    const r = JSON.parse(sessionStorage.getItem(RESUME_KEY) ?? "null") as Resume | null;
    if (!r || r.src !== t.src) return 0;
    const gap = Date.now() - r.savedAt;
    if (gap < 0 || gap > RESUME_WITHIN_MS) return 0;
    const pos = r.at + gap / 1000;
    const span = t.loopEnd - t.loopStart;
    if (pos < t.loopEnd || span <= 0) return Math.min(pos, t.loopEnd);
    return t.loopStart + ((pos - t.loopStart) % span);
  } catch {
    return 0;
  }
}

function writeResume(r: Resume | null) {
  try {
    if (r) sessionStorage.setItem(RESUME_KEY, JSON.stringify(r));
    else sessionStorage.removeItem(RESUME_KEY);
  } catch {}
}

/**
 * 화면에 머무는 동안 반복 재생하는 배경음악. Web Audio의 loopStart·loopEnd로 반복 구간을 샘플 단위로 잇는다.
 * 브라우저가 소리 자동재생을 막으면 첫 클릭·키 입력 때 시작한다.
 * 음소거하면 소리를 멈춰 두었다가, 풀면 멈춘 곳부터 잇는다.
 * useBgmOverride로 다른 곡을 요청하면 잠시 그 곡을 처음부터 틀고, 요청이 풀리면 원래 곡을 멈춘 곳부터 잇는다.
 * 곡은 첫 화면을 다 받은 뒤에 받는다. 다른 곡은 필요한 화면이 useBgmWarm으로 미리 받는다
 */
export function Bgm({ track: { src, loopStart, loopEnd }, volume = 0.35 }: { track: BgmTrack; volume?: number }) {
  // 서버 layout이 넘긴 곡은 페이지를 옮길 때마다 새 객체로 다시 오니, 객체가 아니라 값이 바뀔 때만 다시 시작해야 곡이 끊기지 않는다
  useEffect(() => {
    const track: BgmTrack = { src, loopStart, loopEnd };
    let ctx: AudioContext;
    try {
      // 디코드를 32kHz로 하니 재생도 같은 빠르기로 맞춰 다시 샘플링하지 않게 한다.
      // 배경음악은 늦게 나와도 상관없으니 출력 버퍼를 크게 잡아 화면을 바꾸느라 바쁠 때도 끊기지 않게 한다
      ctx = new AudioContext({ sampleRate: 32000, latencyHint: "playback" });
    } catch {
      try {
        ctx = new AudioContext();
      } catch {
        return;
      }
    }
    const master = ctx.createGain();
    master.gain.value = isBgmMuted() ? 0 : volume;
    master.connect(ctx.destination);
    if (isBgmMuted()) void ctx.suspend().catch(() => {});

    let disposed = false;
    let token = 0;
    let playing: Playing | null = null;
    let mainAt = 0;

    const position = (p: Playing) => {
      const t = p.offset + ctx.currentTime - p.startedAt;
      const { loopStart, loopEnd } = p.track;
      const span = loopEnd - loopStart;
      if (t < loopEnd || span <= 0) return Math.min(t, loopEnd);
      return loopStart + ((t - loopStart) % span);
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
      const buf = await decodeBgm(t.src);
      if (!buf || disposed || my !== token) return;
      const node = ctx.createBufferSource();
      node.buffer = buf;
      node.loop = true;
      node.loopStart = t.loopStart;
      node.loopEnd = t.loopEnd;
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      // 처음부터 트는 곡은 무음을 건너뛰고 바로 크게 낸다. 중간부터 잇는 곡만 서서히 키워 툭 끊기는 소리를 막는다
      const at = from > 0 ? from : leadingSilence(buf);
      if (from > 0) {
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(1, now + FADE);
      }
      node.connect(gain).connect(master);
      node.start(now, at);
      playing = { track: t, node, gain, startedAt: now, offset: at };
    }

    // 자동재생이 막혀 멈춰 있으면 첫 입력 때 깨운다
    const events = ["pointerdown", "keydown", "touchend"] as const;
    const listen = (on: boolean) =>
      events.forEach((e) =>
        on ? window.addEventListener(e, wake, { capture: true }) : window.removeEventListener(e, wake, { capture: true }),
      );
    // iOS는 다른 소리나 선택 창에 밀리면 suspended가 아닌 interrupted로 멈춘다
    function wake() {
      if (!isBgmMuted() && !document.hidden && ctx.state !== "running" && ctx.state !== "closed") void ctx.resume().catch(() => {});
    }
    ctx.onstatechange = () => listen(ctx.state !== "running" && !disposed);
    // 다른 탭으로 가면 멈추고, 돌아오면 이어서 튼다
    const onVisible = () => {
      if (document.hidden) void ctx.suspend().catch(() => {});
      else wake();
    };

    // 음소거는 소리를 끄는 데서 그치지 않고 재생을 멈춰 배터리도 아낀다
    const offMuted = onBgmMuted(() => {
      if (isBgmMuted()) {
        master.gain.value = 0;
        void ctx.suspend().catch(() => {});
      } else {
        master.gain.value = volume;
        wake();
      }
    });

    const offOverride = onBgmOverride((next) => void (next ? play(next, 0) : play(track, mainAt)));

    // 원래 곡의 듣던 위치. 다른 곡이 잠시 나오는 동안은 멈춘 곳을 적는다. 아직 아무것도 틀지 못했으면 적지 않는다
    const save = () => {
      if (!playing) return;
      const at = playing.track.src === track.src ? position(playing) : mainAt;
      writeResume({ src: track.src, at, savedAt: Date.now() });
    };
    const saveTimer = setInterval(save, 1000);

    listen(true);
    wake();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", save);
    // 기다리는 사이 다른 곡 요청이 먼저 들어왔으면 그 곡을 끊지 않는다
    const cancelStart = afterLoad(() => {
      if (token === 0) void play(track, readResume(track));
    });

    return () => {
      disposed = true;
      cancelStart();
      clearInterval(saveTimer);
      writeResume(null);
      listen(false);
      offOverride();
      offMuted();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", save);
      void ctx.close().catch(() => {});
      releaseBgm();
    };
  }, [src, loopStart, loopEnd, volume]);

  return null;
}
