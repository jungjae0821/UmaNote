"use client";

import { useEffect, useRef, useState } from "react";

/** 스킬 아이콘. 원본에 아이콘 파일이 없어 못 불러오면 깨진 그림 대신 빈 동그라미를 둔다 */
export function SkillIcon({ src }: { src?: string }) {
  const [broken, setBroken] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  // 그림 주소가 바뀌면 다시 불러 본다. 화면이 살아나기(hydration) 전에 이미 실패한 그림은 onError가 불리지 않으므로 직접 확인한다
  useEffect(() => {
    const img = ref.current;
    setBroken(!!img && img.complete && img.naturalWidth === 0);
  }, [src]);

  if (!src || broken) return <span className="sk-noicon" aria-hidden />;
  return <img ref={ref} src={src} alt="" width={36} height={36} loading="lazy" onError={() => setBroken(true)} />;
}
