"use client";

import { useCallback, useEffect, useState } from "react";
import { useNow } from "./useToday";
import { dropStarted, readWish, toggleWish, WISH_EVENT, WISH_KEY, writeWish, type WishBanner } from "./wishlist";

/**
 * 이 브라우저의 찜 목록. 저장소를 읽기 전(서버가 그린 화면)에는 null.
 * 다른 화면이나 다른 탭에서 바꿔도 따라간다. 픽업이 시작되면(서버 시각 기준) 목록에서 저절로 빠진다
 */
export function useWishlist() {
  const [list, setList] = useState<WishBanner[] | null>(null);

  useEffect(() => {
    const sync = () => setList(readWish());
    const onStorage = (e: StorageEvent) => {
      if (e.key === WISH_KEY || e.key === null) sync();
    };
    sync();
    window.addEventListener(WISH_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(WISH_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const now = useNow();
  useEffect(() => {
    if (now === null || list === null) return;
    const next = dropStarted(list, now);
    if (next !== list) writeWish(next);
  }, [now, list]);

  const toggle = useCallback((w: WishBanner) => writeWish(toggleWish(readWish(), w)), []);
  const has = useCallback((id: number) => list?.some((w) => w.id === id) ?? false, [list]);

  return { list, has, toggle };
}
