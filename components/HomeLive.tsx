"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IntroVideo } from "@/components/IntroVideo";
import { LIVE_CHANNELS, mergeLive, type LiveStream } from "@/lib/youtubeLive";

/** 화면이 보이는 동안 이 간격으로 라이브를 다시 확인한다 (서버는 1분 캐시) */
const REFRESH_MS = 60 * 1000;

const channelName = (s: LiveStream) => LIVE_CHANNELS.find((c) => c.channel === s.channel)?.name ?? "공식";

/**
 * 공식 유튜브 채널에서 방송 중인 라이브를 홈에서 바로 본다. 방송이 없으면 아무것도 그리지 않는다.
 * 서버가 그린 목록은 시작값으로만 쓰고, 화면에서 /api/live를 다시 읽어 합친다(mergeLive).
 * 첫 번째 방송은 홈을 열면 음소거로 바로 재생된다 (두 방송이 겹쳐 나오지 않게 하나만).
 * 확인 결과에서 두 번 연속 빠지거나 플레이어가 끝났다고 알리면 카드를 치운다.
 * 확인에 실패하면(네트워크·서버 오류) 목록을 그대로 둔다
 */
export function HomeLive({ initial }: { initial: LiveStream[] }) {
  const [streams, setStreams] = useState(initial);
  const current = useRef(initial);
  const misses = useRef<Record<string, number>>({});
  const ended = useRef(new Set<string>());

  const commit = useCallback((list: LiveStream[]) => {
    current.current = list;
    setStreams(list);
  }, []);

  useEffect(() => {
    let alive = true;
    let inflight: AbortController | null = null;
    const refresh = async () => {
      if (document.hidden) return;
      // 탭을 오가며 겹쳐 부르면 앞선 요청을 끊는다. 늦게 온 예전 응답이 새 상태를 덮어쓰지 않게
      inflight?.abort();
      const ctrl = new AbortController();
      inflight = ctrl;
      try {
        const res = await fetch("/api/live", { signal: ctrl.signal });
        if (!res.ok) return;
        const next: unknown = await res.json();
        if (!alive || ctrl.signal.aborted || !Array.isArray(next)) return;
        const merged = mergeLive(current.current, next as LiveStream[], misses.current, ended.current);
        misses.current = merged.misses;
        commit(merged.list);
      } catch {
        // 다음 확인 때 다시 본다
      }
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      inflight?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [commit]);

  const onEnded = (id: string) => {
    ended.current.add(id);
    commit(current.current.filter((s) => s.id !== id));
  };

  if (streams.length === 0) return null;
  return (
    <section className="home-live">
      <h2 className="section-title">공식 유튜브 라이브</h2>
      <div className={`live-list${streams.length > 1 ? " two" : ""}`}>
        {streams.map((s, i) => (
          <div key={s.id} className="panel glass live-card">
            <div className="live-player">
              <IntroVideo id={s.id} title={s.title} autoplayMuted={i === 0} onEnded={() => onEnded(s.id)} />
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
