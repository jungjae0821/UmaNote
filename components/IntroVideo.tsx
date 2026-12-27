"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fit } from "@/lib/img";
import { setVideoPlaying } from "@/lib/videoPlaying";
import "./IntroVideo.css";

type YTPlayer = { playVideo(): void; unMute(): void; destroy(): void };
type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      host: string;
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, number>;
      events: { onReady(e: { target: YTPlayer }): void; onStateChange?(e: { data: number }): void };
    },
  ) => YTPlayer;
};
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const noSubscribe = () => () => {};
/** 브라우저의 데이터 절약 모드 (크롬 계열만 알려 준다) */
const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

let apiLoading: Promise<YTNamespace> | null = null;

/** API 스크립트가 이 시간 안에 준비되지 않으면 실패로 보고 iframe을 바로 띄운다 */
const API_TIMEOUT_MS = 10_000;

/** YouTube 플레이어 API를 한 번만 불러온다 */
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const prev = window.onYouTubeIframeAPIReady;
    const onReady = () => {
      prev?.();
      window.clearTimeout(timer);
      if (window.YT) resolve(window.YT);
    };
    const fail = () => {
      script.remove();
      if (window.onYouTubeIframeAPIReady === onReady) window.onYouTubeIframeAPIReady = prev;
      apiLoading = null;
      reject(new Error("YouTube API"));
    };
    const timer = window.setTimeout(fail, API_TIMEOUT_MS);
    window.onYouTubeIframeAPIReady = onReady;
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      window.clearTimeout(timer);
      fail();
    };
    document.head.append(script);
  });
  return apiLoading;
}

/**
 * 처음엔 썸네일만 두고, 누르면 그때 YouTube 플레이어를 불러온다 (페이지마다 플레이어 스크립트를 받지 않게).
 * 휴대폰·태블릿은 소리 나는 자동재생을 막아 플레이어를 한 번 더 눌러야 해서, 플레이어 API로 바로 재생시킨다.
 * 눌러서 틀면 음소거로 재생하지는 않는다 (막히면 플레이어를 한 번 더 누르면 소리와 함께 재생된다).
 * vertical: 세로 쇼츠를 가로 칸 가운데에 두고, 양옆은 같은 썸네일을 흐리게 깐다.
 * autoplayMuted: 누르지 않아도 화면에 붙자마자 음소거로 재생한다 (브라우저가 소리 나는 자동재생은 막는다).
 * 데이터 절약 모드에서는 자동재생하지 않고 썸네일을 둔다. onEnded는 플레이어가 끝났다고 알릴 때(생방송 종료 포함) 부른다
 */
export function IntroVideo({
  id,
  title,
  vertical = false,
  autoplayMuted = false,
  onEnded,
}: {
  id: string;
  title: string;
  vertical?: boolean;
  autoplayMuted?: boolean;
  onEnded?: () => void;
}) {
  const [clicked, setClicked] = useState(false);
  const [failed, setFailed] = useState(false);
  // 같은 자리에서 다른 영상으로 바뀌면 누른 상태·실패 상태를 처음으로 돌린다
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setClicked(false);
    setFailed(false);
  }
  const mount = useRef<HTMLDivElement>(null);
  const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  // 서버가 그린 화면에서는 썸네일로 두고, 브라우저에 붙은 뒤에 자동재생한다
  const autoStart = useSyncExternalStore(
    noSubscribe,
    () => autoplayMuted && !saveData(),
    () => false,
  );
  const playing = clicked || autoStart;
  const muted = !clicked;
  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onEndedRef.current = onEnded;
  });

  useEffect(() => {
    if (!playing || failed || !mount.current) return;
    let player: YTPlayer | null = null;
    let cancelled = false;
    const key = Symbol(id);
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
          playerVars: { autoplay: 1, playsinline: 1, rel: 0, mute: muted ? 1 : 0 },
          events: {
            onReady: ({ target: p }) => {
              if (!muted) p.unMute();
              p.playVideo();
            },
            // 0: 끝남 (생방송이 끝났을 때도 온다), 1: 재생, 3: 버퍼링
            onStateChange: ({ data }) => {
              setVideoPlaying(key, data === 1 || data === 3);
              if (data === 0) onEndedRef.current?.();
            },
          },
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      setVideoPlaying(key, false);
      try {
        player?.destroy();
      } catch {
        // 플레이어가 반쯤 만들어진 채 실패했으면 destroy가 던질 수 있다
      }
      target.remove();
    };
  }, [playing, muted, failed, id]);

  // API를 못 불러오면 예전처럼 iframe을 바로 띄운다
  const player = !playing ? (
    <button type="button" className="iv-thumb" onClick={() => {
        setClicked(true);
      }} aria-label={`${title} 재생`}>
      <img {...fit(thumb, 360)} alt="" fetchPriority="high" />
      <span className="iv-play" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
        </svg>
      </span>
    </button>
  ) : failed ? (
    <iframe
      className="iv-frame"
      src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0${muted ? "&mute=1" : ""}`}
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
      <img className="iv-backdrop" {...fit(thumb, 128)} alt="" loading="lazy" aria-hidden="true" />
      <div className="iv-portrait">{player}</div>
    </div>
  );
}
