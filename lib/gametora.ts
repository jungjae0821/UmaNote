// gametora 데이터를 가져와 화면에서 쓰는 모양으로 바꾼다. 구역별 구현은 lib/gametora/ 아래에 있다.
import "server-only";
export { dataUrl, load } from "./gametora/core";
export * from "./gametora/cards";
export * from "./gametora/banners";
export * from "./gametora/events";
export * from "./gametora/courses";
