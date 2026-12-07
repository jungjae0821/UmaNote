"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { monthOf } from "@/lib/dates";
import { useToday } from "@/lib/useToday";

/** 가장 넓은 화면 기준 개수. 좁은 화면에서는 home.css가 뒤쪽 눈송이를 숨겨 밀도를 맞춘다 */
const COUNT = 80;

/** 0~1 사이 고정된 값. 서버와 브라우저가 같은 눈송이를 그리도록 Math.random 대신 쓴다 */
function hash(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const FLAKES = Array.from({ length: COUNT }, (_, i) => {
  const fall = 10 + hash(i, 1) * 12; // 화면 높이를 떨어지는 데 10~22초
  return {
    // 황금비 수열로 가로 위치를 고른다. 앞에서 몇 개만 남겨도(좁은 화면) 한쪽에 몰리지 않고 고르게 퍼진다
    left: `${((((i * 0.618034 + hash(i, 2) * 0.04) % 1) + 1) % 1 * 100).toFixed(2)}%`,
    size: `${(2 + hash(i, 3) * 3.5).toFixed(1)}px`,
    opacity: (0.45 + hash(i, 4) * 0.5).toFixed(2),
    fall: `${fall.toFixed(1)}s`,
    // 처음부터 화면 곳곳에 흩어져 있도록 음수 지연으로 주기 중간에서 시작한다
    delay: `${(-hash(i, 5) * fall).toFixed(1)}s`,
    sway: `${(3 + hash(i, 6) * 4).toFixed(1)}s`,
    drift: `${(6 + hash(i, 7) * 14).toFixed(0)}px`,
  };
});

/** 12월 한 달만(한국 날짜) 배경 위·패널 뒤로 눈이 내린다. body에서 .wash보다 뒤에 붙어 같은 z-index -1이라도 그 위에 그려진다 */
export function Snow({ today: serverToday }: { today: number }) {
  const today = useToday(serverToday);
  // 페이지 전환 애니메이션(transform)이 fixed 위치를 흔들지 않도록 body 바로 아래에 그린다. 그래서 마운트 뒤에만 나온다
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || monthOf(today).m !== 12) return null;
  return createPortal(
    <div className="snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="snow-flake"
          style={
            {
              left: f.left,
              animationDuration: f.fall,
              animationDelay: f.delay,
            } as CSSProperties
          }
        >
          <span
            style={
              {
                width: f.size,
                height: f.size,
                opacity: f.opacity,
                animationDuration: f.sway,
                "--drift": f.drift,
              } as CSSProperties
            }
          />
        </span>
      ))}
    </div>,
    document.body,
  );
}
