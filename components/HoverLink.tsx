"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * 목록처럼 한 화면에 여러 개 놓이는 링크. 기본 Link는 화면에 보이는 것마다 다음 페이지를 미리 받아서
 * 긴 목록을 스크롤하면 요청이 수백 개 쏟아진다. 올려놓거나 누르기 시작한 링크만 미리 받는다
 */
export function HoverLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [near, setNear] = useState(false);
  const warm = () => setNear(true);
  return <Link {...props} prefetch={near ? null : false} onMouseEnter={warm} onTouchStart={warm} onFocus={warm} />;
}
