"use client";

import { useEffect, useState } from "react";
import {

  applyBundle,
  buildBundle,
  CODE_LENGTH,
  normalizeCode,
  summarizeBundle,
  type BundleSummary,
  type TransferBundle,
} from "@/lib/transfer";

type Sent = { code: string; expiresAt: number };

/** 화면에 보일 오류 문구. 연결이 끊겼을 때 브라우저가 주는 영어 문구("Failed to fetch") 대신 우리말로 */
const errorText = (err: unknown, fallback: string) =>
  err instanceof TypeError ? "인터넷 연결을 확인한 뒤 다시 시도해 주세요." : (err as Error)?.message || fallback;

const errorOf = async (res: Response, fallback: string) => ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? fallback;

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return [now, setNow] as const;
}

function SendPanel() {
  const [sent, setSent] = useState<Sent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useNow(sent !== null);
  const left = sent ? Math.max(0, Math.floor((sent.expiresAt - now) / 1000)) : 0;
  const expired = sent !== null && left === 0;

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const bundle = buildBundle((k) => localStorage.getItem(k));
      const res = await fetch("/api/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bundle) });
      if (!res.ok) throw new Error(await errorOf(res, "코드를 만들지 못했습니다."));
      const { code, expiresInSec } = (await res.json()) as { code: string; expiresInSec: number };
      // 1초 시계는 코드가 생긴 뒤에야 돌므로, 남은 시간이 맞게 나오도록 지금 시각도 같이 맞춘다
      const at = Date.now();
      setNow(at);
      setSent({ code, expiresAt: at + expiresInSec * 1000 });
    } catch (err) {
      setError(errorText(err, "코드를 만들지 못했습니다."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel glass sync-panel">
      <h2>이 기기 데이터 보내기</h2>
      <p className="sync-desc">코드를 만든 뒤 받을 기기에서 10분 안에 입력하세요. 코드는 한 번만 쓸 수 있습니다.</p>
      {sent && !expired ? (
        <>
          <p className="sync-code" aria-label={`코드 ${sent.code.split("").join(" ")}`}>
            {sent.code}
          </p>
          <p className="sync-left">
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} 남음
          </p>
          <p className="sync-desc">코드를 만든 뒤 이 기기에서 바꾼 내용은 옮겨지지 않습니다. 바꿨다면 새 코드를 만드세요.</p>
          <button type="button" className="btn" onClick={create} disabled={busy}>
            새 코드 만들기
          </button>
        </>
      ) : (
        <>
          {expired && <p className="sync-desc">코드 시간이 지났습니다.</p>}
          <button type="button" className="btn primary" onClick={create} disabled={busy}>
            {busy ? "만드는 중…" : "코드 만들기"}
          </button>
        </>
      )}
      {error && <p className="sync-error" role="alert">{error}</p>}
    </section>
  );
}

function SummaryList({ s }: { s: BundleSummary }) {
  const rows: string[] = [];
  if (s.calc) rows.push("사료계산기 입력");
  if (s.jewels) rows.push("보유 쥬얼(입력한 시각 포함)");
  if (s.wish > 0) rows.push(`찜한 픽업 ${s.wish}개`);
  if (s.simBanners > 0) rows.push(`가챠 시뮬레이터 기록 (배너 ${s.simBanners}개)`);
  if (s.stepUp) rows.push("셀렉트 스텝업 기록");
  return (
    <ul className="sync-list">
      {rows.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
}

function ReceivePanel() {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [received, setReceived] = useState<TransferBundle | null>(null);
  const [done, setDone] = useState(false);

  const code = normalizeCode(input);

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code) {
      setError(`코드 ${CODE_LENGTH}자리를 확인해 주세요.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/transfer/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      if (!res.ok) throw new Error(await errorOf(res, "데이터를 받지 못했습니다."));
      const { bundle } = (await res.json()) as { bundle: TransferBundle };
      setReceived(bundle);
    } catch (err) {
      setError(errorText(err, "데이터를 받지 못했습니다."));
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!received) return;
    try {
      applyBundle(received, localStorage);
      setDone(true);
      setReceived(null);
    } catch {
      setError("이 브라우저에 저장하지 못했습니다. 저장 공간이나 개인정보 보호 모드를 확인해 주세요.");
    }
  };

  if (done) {
    return (
      <section className="panel glass sync-panel">
        <h2>다른 기기 데이터 받기</h2>
        <p className="sync-desc">옮기기를 마쳤습니다.</p>
        {/* 홈과 사이드바가 새 값을 다시 읽도록 페이지를 새로 연다 */}
        <a className="btn primary" href="/">
          홈으로
        </a>
      </section>
    );
  }

  if (received) {
    const s = summarizeBundle(received);
    return (
      <section className="panel glass sync-panel">
        <h2>다른 기기 데이터 받기</h2>
        {s.empty ? (
          <p className="sync-desc">보낸 기기에 옮길 데이터가 없습니다. 그대로 넣으면 이 기기의 데이터가 비워집니다.</p>
        ) : (
          <>
            <p className="sync-desc">받은 데이터</p>
            <SummaryList s={s} />
          </>
        )}
        <p className="sync-warn">이 기기에 있던 사료계산기 입력·찜·뽑기 기록은 받은 데이터로 바뀝니다.</p>
        <div className="sync-actions">
          <button type="button" className="btn primary" onClick={apply}>
            이 기기에 넣기
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setReceived(null);
              setInput("");
            }}
          >
            취소
          </button>
        </div>
        <p className="sync-desc">취소하면 같은 코드는 다시 쓸 수 없습니다. 보내는 기기에서 새 코드를 만들어 주세요.</p>
        {error && <p className="sync-error" role="alert">{error}</p>}
      </section>
    );
  }

  return (
    <section className="panel glass sync-panel">
      <h2>다른 기기 데이터 받기</h2>
      <p className="sync-desc">보내는 기기에 나온 코드 {CODE_LENGTH}자리를 입력하세요.</p>
      <form className="sync-form" onSubmit={claim}>
        <label className="field">
          <span>코드</span>
          <input
            className="input sync-input"
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            maxLength={CODE_LENGTH + 2}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="6자리"
          />
        </label>
        <button type="submit" className="btn primary" disabled={busy || !code}>
          {busy ? "받는 중…" : "받기"}
        </button>
      </form>
      {error && <p className="sync-error" role="alert">{error}</p>}
    </section>
  );
}

/** 보내기·받기 두 칸. 로그인 없이 브라우저 저장값을 다른 기기로 한 번 옮긴다 */
export function SyncView() {
  return (
    <div className="sync-grid">
      <SendPanel />
      <ReceivePanel />
    </div>
  );
}
