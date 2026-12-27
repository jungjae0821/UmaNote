"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

const MAX = 2000;

/** 사이드바 설정 묶음의 "문의하기". 누르면 글 한 칸짜리 창이 뜬다 */
export function FeedbackButton() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  const show = () => {
    if (state === "sent") {
      setText("");
      setState("idle");
    }
    setError("");
    setOpen(true);
  };

  const send = async () => {
    if (!text.trim() || state === "sending") return;
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, page: pathname }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      setState("sent");
    } catch (err) {
      setState("idle");
      setError((err as Error).message);
    }
  };

  return (
    <>
      <button type="button" className="nav-link" onClick={show} title="문의하기">
        <Icon name="chat" />
        <span className="nav-label">문의하기</span>
      </button>
      <dialog
        ref={ref}
        className="feedback-dialog glass"
        aria-labelledby="feedback-title"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false);
        }}
      >
        <h2 id="feedback-title">문의하기</h2>
        {state === "sent" ? (
          <>
            <p className="feedback-done">보내 주셔서 고맙습니다! 최대한 빨리 확인하고 반영할게요.</p>
            <div className="feedback-actions">
              <button type="button" className="btn primary" onClick={() => setOpen(false)} autoFocus>
                닫기
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              className="input feedback-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX}
              rows={7}
              placeholder="건의사항이나 버그를 적어 주세요"
              aria-label="문의 내용"
              autoFocus
            />
            {error && <p className="feedback-error">{error}</p>}
            <div className="feedback-actions">
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                취소
              </button>
              <button type="submit" className="btn primary" disabled={!text.trim() || state === "sending"}>
                {state === "sending" ? "보내는 중" : "보내기"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
