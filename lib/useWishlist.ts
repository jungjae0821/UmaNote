"use client";

import { useCallback, useEffect, useState } from "react";
import { readWish, toggleWish, WISH_EVENT, WISH_KEY, writeWish, type WishBanner } from "./wishlist";

/**
 * 이 브라우저의 찜 목록. 저장소를 읽기 전(서버가 그린 화면)에는 null.
 * 다른 화면이나 다른 탭에서 바꿔도 따라간다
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

  const toggle = useCallback((w: WishBanner) => writeWish(toggleWish(readWish(), w)), []);
  const has = useCallback((id: number) => list?.some((w) => w.id === id) ?? false, [list]);

  return { list, has, toggle };
}
