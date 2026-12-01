"use client";

import { useState } from "react";

/**
 * 처음엔 썸네일만 두고, 누르면 그때 YouTube 플레이어를 불러온다 (페이지마다 플레이어 스크립트를 받지 않게).
 * vertical: 세로 쇼츠를 가로 칸 가운데에 두고, 양옆은 같은 썸네일을 흐리게 깐다
 */
export function IntroVideo({ id, title, vertical = false }: { id: string; title: string; vertical?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const player = playing ? (
    <iframe
      className="iv-frame"
      src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
    />
  ) : (
    <button type="button" className="iv-thumb" onClick={() => setPlaying(true)} aria-label={`${title} 재생`}>
      <img src={thumb} alt="" loading="lazy" />
      <span className="iv-play" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
        </svg>
      </span>
    </button>
  );
  if (!vertical) return player;
  return (
    <div className="iv-vertical">
      <img className="iv-backdrop" src={thumb} alt="" loading="lazy" aria-hidden="true" />
      <div className="iv-portrait">{player}</div>
    </div>
  );
}
