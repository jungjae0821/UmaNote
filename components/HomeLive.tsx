"use client";

import { useEffect, useRef, useState } from "react";
import { IntroVideo } from "@/components/IntroVideo";
import { LIVE_CHANNELS, type LiveStream } from "@/lib/youtubeLive";

/** 화면이 보이는 동안 이 간격으로 라이브를 다시 확인한다 (서버는 2분 캐시) */
const REFRESH_MS = 3 * 60 * 1000;

const channelName = (s: LiveStream) => LIVE_CHANNELS.find((c) => c.channel === s.channel)?.name ?? "공식";

/**
 * 공식 유튜브 채널에서 방송 중인 라이브를 홈에서 바로 본다. 방송이 없으면 아무것도 그리지 않는다.
 * 홈은 1시간 캐시라 서버가 그린 목록은 시작값으로만 쓰고, 화면에서 /api/live를 다시 읽는다.
 * 첫 번째 방송은 홈을 열면 음소거로 바로 재생된다 (두 방송이 겹쳐 나오지 않게 하나만).
 * 보고 있는 방송은 끝나거나 확인에 실패해도 플레이어를 치우지 않는다
 */
export function HomeLive({ initial }: { initial: LiveStream[] }) {
  const [streams, setStreams] = useState(initial);
  const watching = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/live");
        if (!res.ok) return;
        const next = (await res.json()) as LiveStream[];
        if (!alive || !Array.isArray(next)) return;
        // 순서를 지켜 자동재생 중인 첫 방송이 뒤로 밀려 꺼지지 않게 하고, 새로 시작한 방송은 뒤에 붙인다
        setStreams((prev) => [
          ...prev.flatMap((s) => {
            const now = next.find((n) => n.id === s.id);
            return now ? [now] : watching.current.has(s.id) ? [s] : [];
          }),
          ...next.filter((n) => !prev.some((s) => s.id === n.id)),
        ]);
      } catch {
        // 다음 확인 때 다시 본다
      }
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  if (streams.length === 0) return null;
  return (
    <section className="home-live">
      <h2 className="section-title">공식 유튜브 라이브</h2>
      <div className={`live-list${streams.length > 1 ? " two" : ""}`}>
        {streams.map((s, i) => (
          <div key={s.id} className="panel glass live-card">
            <div className="live-player">
              <IntroVideo id={s.id} title={s.title} autoplayMuted={i === 0} onPlay={() => watching.current.add(s.id)} />
            </div>
            <div className="live-info">
              <span className="chip live-chip">방송 중</span>
              <div className="live-text">
                <b title={s.title}>{s.title}</b>
                <span>{channelName(s)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
