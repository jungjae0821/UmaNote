"use client";

import { useEffect, useState } from "react";
import { serverStatus, type ServerNotice, type ServerNotices } from "@/lib/maintenanceStatus";
import { useNow } from "@/lib/useToday";

const REFRESH_MS = 5 * 60_000;
/** 캐시가 이보다 오래된 것을 주면 새로 만들어질 때까지 잠깐 뒤 다시 받는다 */
const STALE_SEC = 15 * 60;
const RETRY_MS = 3000;
const MAX_TRIES = 3;
/** 새로 받기에 잠깐 실패해도 이 시간 안에 받은 공지는 그대로 두고 판정한다(곧바로 "확인 불가"로 바꾸지 않는다) */
const KEEP_MS = 30 * 60_000;

function Server({ name, notice, now }: { name: string; notice: ServerNotice | undefined; now: number | null }) {
  const s = notice === undefined || now === null ? null : serverStatus(notice, now);
  const className = `server-chip${s ? ` ${s.state}` : ""}`;
  const body = (
    <>
      <span>
        {name}
        <span className="server-word">서버</span>
      </span>{" "}
      <b>{s ? s.text : "확인 중"}</b>
    </>
  );
  return s?.url ? (
    <a href={s.url} target="_blank" rel="noreferrer" className={className}>
      {body}
    </a>
  ) : (
    <span className={className}>{body}</span>
  );
}

/**
 * 홈 제목 줄 맨 오른쪽의 한국·일본서버 상태. 공식 점검 공지로 판정하며 실제 접속을 확인하지는 않는다.
 * 첫 화면은 홈을 그릴 때 읽은 공지로 바로 보여 준다. 홈은 1시간 캐시라서 마운트한 뒤 공지를 새로 받아 바꾸고 5분마다 다시 받는다.
 * 점검 중인지는 서버 시각으로 1분마다 다시 판정한다
 */
export function ServerStatus({ initial, serverNow }: { initial: ServerNotices; serverNow: number }) {
  const now = useNow() ?? serverNow;
  const [notices, setNotices] = useState<Partial<ServerNotices>>(initial);

  useEffect(() => {
    let alive = true;
    let retry = 0;
    let last = 0;
    let goodAt = 0;
    const load = async (tries = 1) => {
      window.clearTimeout(retry);
      last = Date.now();
      let next: ServerNotices | null = null;
      let stale = false;
      try {
        const res = await fetch("/api/notices/servers", { cache: "no-store" });
        if (res.ok) {
          next = (await res.json()) as ServerNotices;
          // 브라우저 시계 대신 응답 시각을 쓴다. CDN 캐시면 Date는 만들어진 때라서 Age를 더한다
          const served = Date.parse(res.headers.get("date") ?? "") / 1000 + (Number(res.headers.get("age")) || 0);
          // Date 헤더가 없으면 오래됐는지 알 수 없어 받은 그대로 쓴다
          stale = Number.isFinite(served) && served - next.checkedAt > STALE_SEC;
        }
      } catch {}
      if (!alive) return;
      if ((stale || !next) && tries < MAX_TRIES) {
        retry = window.setTimeout(() => load(tries + 1), RETRY_MS);
        return;
      }
      // 끝내 못 받았으면 다음 1분 확인 때 바로 다시 받는다
      if (!next || stale) last = 0;
      if (next && !stale) {
        goodAt = Date.now();
        setNotices(next);
      } else if (Date.now() - goodAt > KEEP_MS) setNotices({ kr: null, jp: null });
    };
    // 가려진 탭은 쉬다가 다시 보일 때 밀린 만큼 받는다
    const refresh = () => {
      if (!document.hidden && Date.now() - last >= REFRESH_MS) load();
    };
    load();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      window.clearTimeout(retry);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return (
    <section className="home-servers" aria-label="서버 상태">
      <Server name="한국" notice={notices.kr} now={now} />
      <Server name="일본" notice={notices.jp} now={now} />
    </section>
  );
}
