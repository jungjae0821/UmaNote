"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/** 화면 한 장 반쯤 내려가면 오른쪽 아래에 나타나는 "맨 위로" 버튼 */
export function ScrollTop() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setShow(window.scrollY > window.innerHeight * 1.5);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const onClick = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      className={`scroll-top glass${show ? " on" : ""}`}
      onClick={onClick}
      aria-label="맨 위로"
      title="맨 위로"
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
    >
      <Icon name="arrowUp" />
    </button>
  );
}
