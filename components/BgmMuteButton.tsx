"use client";

import { setBgmMuted, useBgmMuted } from "@/lib/bgm";
import { Icon } from "./Icon";

/** 배경음악 켜기·끄기. 누른 상태는 이 기기에 기억한다 */
export function BgmMuteButton() {
  const muted = useBgmMuted();
  return (
    <button
      type="button"
      className="bgm-mute"
      aria-pressed={muted}
      aria-label={muted ? "배경음악 켜기" : "배경음악 끄기"}
      title={muted ? "배경음악 켜기" : "배경음악 끄기"}
      onClick={() => setBgmMuted(!muted)}
    >
      <Icon name={muted ? "volumeOff" : "volume"} />
      배경음악
    </button>
  );
}
