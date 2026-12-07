"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/** 크롬·엣지·삼성 인터넷이 설치 가능할 때 보내는 이벤트 (표준 타입에 없다) */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * 사이드바 맨 아래 "앱으로 설치". 크롬 계열은 설치 창을 바로 띄우고,
 * iOS 사파리는 설치 이벤트가 없어 공유 메뉴에서 추가하는 방법을 펼쳐 보여 준다. 이미 설치한 앱 안에서는 숨긴다
 */
export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    setIos(isIos());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!prompt && !ios) return null;

  const onClick = async () => {
    if (prompt) {
      await prompt.prompt();
      await prompt.userChoice;
      setPrompt(null);
    } else {
      setHintOpen((v) => !v);
    }
  };

  return (
    <div className="nav-install">
      <button
        type="button"
        className="nav-link"
        onClick={onClick}
        aria-expanded={prompt ? undefined : hintOpen}
        title={prompt ? "앱으로 설치" : "홈 화면에 추가"}
      >
        <Icon name="download" />
        <span className="nav-label">{prompt ? "앱으로 설치" : "홈 화면에 추가"}</span>
      </button>
      {hintOpen && <p className="nav-install-hint">사파리 아래쪽 공유 버튼을 누른 뒤 「홈 화면에 추가」를 고르세요.</p>}
    </div>
  );
}
