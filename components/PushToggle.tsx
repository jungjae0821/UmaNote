"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type State = "off" | "on" | "denied" | "busy";

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const post = (method: "POST" | "DELETE", body: unknown) =>
  fetch("/api/push/subscribe", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/**
 * 사이드바 맨 아래 "점검 알림 받기". 앱으로 설치해 연 화면에서만 보인다(설치 버튼과 같은 자리).
 * 켜면 무점검 업데이트·점검·임시 점검 공지가 올라올 때 푸시 알림이 온다. iOS는 홈 화면에 추가한 앱에서만 푸시를 받을 수 있다
 */
export function PushToggle() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!VAPID_KEY || !isStandalone() || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    let cancelled = false;
    (async () => {
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      if (cancelled) return;
      if (sub) {
        setState("on");
        // 서버 저장소와 어긋나지 않게 켜져 있는 구독을 한 번 더 알려 둔다
        post("POST", sub.toJSON()).catch(() => {});
      } else {
        setState(Notification.permission === "denied" ? "denied" : "off");
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === null) return null;

  const turnOn = async () => {
    // 권한은 누른 순간에 물어야 한다(iOS는 그 밖에서 물으면 거절된다)
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setState(permission === "denied" ? "denied" : "off");
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_KEY!) });
    const res = await post("POST", sub.toJSON());
    if (!res.ok) {
      await sub.unsubscribe();
      throw new Error();
    }
    setState("on");
  };

  const turnOff = async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await post("DELETE", { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    }
    setState("off");
  };

  const onClick = async () => {
    if (state === "busy" || state === "denied") return;
    const prev = state;
    setError("");
    setState("busy");
    try {
      await (prev === "on" ? turnOff() : turnOn());
    } catch {
      setState(prev);
      setError("알림 설정을 바꾸지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    }
  };

  const label = state === "on" ? "점검 알림 끄기" : "점검 알림 받기";

  return (
    <div className="nav-install">
      <button type="button" className="nav-link" onClick={onClick} aria-pressed={state === "on"} disabled={state === "busy"} title={label}>
        <Icon name="bell" />
        <span className="nav-label">{label}</span>
      </button>
      {state === "denied" && <p className="nav-install-hint">알림이 차단되어 있습니다. 기기 설정에서 우마노트 알림을 허용해 주세요.</p>}
      {error && <p className="nav-install-hint">{error}</p>}
    </div>
  );
}
