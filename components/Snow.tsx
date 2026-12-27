"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { monthOf } from "@/lib/dates";
import { useToday } from "@/lib/useToday";
import { useVideoPlaying } from "@/lib/videoPlaying";

/** 눈송이 하나가 떨어지는 동안 좌우로 흔들린다. 값은 개수만큼 고정해 두고 시각만 바꿔 그린다 */
type Flake = { left: number; size: number; opacity: number; fall: number; phase: number; sway: number; drift: number };

/** 0~1 사이 고정된 값 */
function hash(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const FLAKES: Flake[] = Array.from({ length: 80 }, (_, i) => ({
  // 황금비 수열로 가로 위치를 고른다. 앞에서 몇 개만 그려도(좁은 화면) 한쪽에 몰리지 않고 고르게 퍼진다
  left: (i * 0.618034 + hash(i, 2) * 0.04) % 1,
  size: 2 + hash(i, 3) * 3.5,
  opacity: 0.45 + hash(i, 4) * 0.5,
  fall: 10 + hash(i, 1) * 12, // 화면 높이를 떨어지는 데 10~22초
  phase: hash(i, 5), // 처음부터 화면 곳곳에 흩어져 있도록 주기 중간에서 시작한다
  sway: 3 + hash(i, 6) * 4,
  drift: 6 + hash(i, 7) * 14,
}));

/** 화면이 좁을수록 눈송이를 줄여 밀도를 비슷하게 둔다 */
const countFor = (w: number) => (w >= 1600 ? 80 : w >= 1024 ? 60 : w >= 768 ? 40 : 25);

/** 초당 30장이면 천천히 떨어지는 눈에는 충분하다. 144Hz 화면에서 매 프레임 화면 전체를 다시 합성하지 않게 한다 */
const FRAME_MS = 1000 / 30;

/** 번짐까지 그려 둔 눈송이 그림. 매번 그림자를 계산하지 않고 이 그림을 크기만 바꿔 찍는다 */
const SPRITE = 32;
const SPRITE_DOT = 10; // 그림 안에서 흰 점의 지름
function makeSprite(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE;
  const g = c.getContext("2d");
  if (!g) return c;
  const mid = SPRITE / 2;
  const glow = g.createRadialGradient(mid, mid, SPRITE_DOT / 2, mid, mid, mid);
  glow.addColorStop(0, "rgba(255,255,255,0.4)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, SPRITE, SPRITE);
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(mid, mid, SPRITE_DOT / 2, 0, Math.PI * 2);
  g.fill();
  return c;
}

/**
 * 12월 한 달만(한국 날짜) 배경 위·패널 뒤로 눈이 내린다. body에서 .wash보다 뒤에 붙어 같은 z-index -1이라도 그 위에 그려진다.
 * 눈송이마다 요소를 두면 애니메이션 레이어가 100개 넘게 생겨 홈 전체가 버벅이므로 캔버스 한 장에 그린다.
 * 홈에서 유튜브 영상(라이브)이 재생되는 동안에는 화면 전체를 다시 그리는 일이 영상을 끊기게 해서 눈을 치운다
 */
export function Snow({ today: serverToday }: { today: number }) {
  const today = useToday(serverToday);
  // 페이지 전환 애니메이션(transform)이 fixed 위치를 흔들지 않도록 body 바로 아래에 그린다. 그래서 마운트 뒤에만 나온다
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const video = useVideoPlaying();
  if (!mounted || video || monthOf(today).m !== 12) return null;
  return createPortal(<SnowCanvas />, document.body);
}

function SnowCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const sprite = makeSprite();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      last = 0;
    };
    // 안 보이는 탭에서는 브라우저가 requestAnimationFrame을 멈춘다
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // 60Hz 화면에서 프레임 간격이 조금씩 흔들려도 두 장에 한 번씩 고르게 그리도록 여유를 둔다
      if (now - last < FRAME_MS - 4) return;
      last = now;
      const { width, height } = canvas;
      const sec = now / 1000;
      g.clearRect(0, 0, width, height);
      for (const f of FLAKES.slice(0, countFor(width))) {
        const y = ((sec / f.fall + f.phase) % 1) * (height + 16) - 8;
        const x = f.left * width - f.drift * Math.cos((Math.PI * sec) / f.sway);
        const d = f.size * (SPRITE / SPRITE_DOT);
        g.globalAlpha = f.opacity;
        g.drawImage(sprite, x - d / 2, y - d / 2, d, d);
      }
    };
    const start = () => {
      cancelAnimationFrame(frame);
      if (!reduced.matches) frame = requestAnimationFrame(draw);
      else g.clearRect(0, 0, canvas.width, canvas.height);
    };

    resize();
    start();
    window.addEventListener("resize", resize);
    reduced.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      reduced.removeEventListener("change", start);
    };
  }, []);

  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}
