"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

/**
 * 기록 초기화 버튼과 확인 창. window.confirm은 앱에서 페이지를 멈춰 배경음악까지 끊기므로 화면 안의 창으로 묻는다
 */
export function ConfirmReset({ message, onConfirm }: { message: string; onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        <Icon name="reset" />
        초기화
      </button>
      <dialog
        ref={ref}
        className="sim-confirm glass"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false);
        }}
      >
        <p>{message}</p>
        <div className="sim-confirm-actions">
          <button type="button" className="btn" onClick={() => setOpen(false)} autoFocus>
            취소
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            지우기
          </button>
        </div>
      </dialog>
    </>
  );
}
