// 사료계산기 화면들이 같이 쓰는 표시 글
import { packPrice } from "@/lib/calcOptions";
import type { JewelPackSale } from "@/lib/jewelPlan";
import { formatCount as num } from "@/lib/format";

export const LANE_NAME = { train: "육성", support: "서포트" } as const;
/** 흑우팩 n회 값: 한국 가격을 아는 크기만 "198,000원"처럼, 모르면 빈 글 */
export const wonOf = (s: JewelPackSale, n: number) => {
  const price = packPrice(s);
  return price === null ? "" : `${num(price * n)}원`;
};
