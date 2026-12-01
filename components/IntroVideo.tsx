"use client";

import { useEffect, useRef, useState } from "react";

type YTPlayer = { playVideo(): void; mute(): void; getPlayerState(): number; destroy(): void };
type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      host: string;
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, number>;
      events: { onReady(e: { target: YTPlayer }): void };
    },
  ) => YTPlayer;
};
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoading: Promise<YTNamespace> | null = null;

/** YouTube 플레이어 API를 한 번만 불러온다 */
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiLoading ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      apiLoading = null;
      reject(new Error("YouTube API"));
    };
    document.head.append(script);
  });
  return apiLoading;
}

const PLAYING = 1;
const BUFFERING = 3;

/**
 * 처음엔 썸네일만 두고, 누르면 그때 YouTube 플레이어를 불러온다 (페이지마다 플레이어 스크립트를 받지 않게).
 * 휴대폰·태블릿은 소리 나는 자동재생을 막아 플레이어를 한 번 더 눌러야 해서, 플레이어 API로 바로 재생시키고
 * 그래도 막히면 음소거로 재생한다 (플레이어에서 소리를 켤 수 있다).
 * vertical: 세로 쇼츠를 가로 칸 가운데에 두고, 양옆은 같은 썸네일을 흐리게 깐다
 */
export function IntroVideo({ id, title, vertical = false }: { id: string; title: string; vertical?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const mount = useRef<HTMLDivElement>(null);
  const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

  useEffect(() => {
    if (!playing || failed || !mount.current) return;
    let player: YTPlayer | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const target = document.createElement("div");
    mount.current.append(target);
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        player = new YT.Player(target, {
          host: "https://www.youtube-nocookie.com",
          videoId: id,
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
          events: {
            onReady: ({ target: p }) => {
              p.playVideo();
              timer = setTimeout(() => {
                const state = p.getPlayerState();
                if (state !== PLAYING && state !== BUFFERING) {
                  p.mute();
                  p.playVideo();
                }
              }, 1000);
            },
          },
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      clearTimeout(timer);
      player?.destroy();
      target.remove();
    };
  }, [playing, failed, id]);

  // API를 못 불러오면 예전처럼 iframe을 바로 띄운다
  const player = !playing ? (
    <button type="button" className="iv-thumb" onClick={() => setPlaying(true)} aria-label={`${title} 재생`}>
      <img src={thumb} alt="" loading="lazy" />
      <span className="iv-play" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
        </svg>
      </span>
    </button>
  ) : failed ? (
    <iframe
      className="iv-frame"
      src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
    />
  ) : (
    <div className="iv-frame" ref={mount} />
  );
  if (!vertical) return player;
  return (
    <div className="iv-vertical">
      <img className="iv-backdrop" src={thumb} alt="" loading="lazy" aria-hidden="true" />
      <div className="iv-portrait">{player}</div>
    </div>
  );
}
