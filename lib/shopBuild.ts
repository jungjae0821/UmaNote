// 상품정보(선택권·확정 가챠)와 셀렉트 스텝업을 공지·시트·gametora 자료에서 만드는 순수 함수.
// scripts/sync-shop.mjs(스냅샷)와 lib/shop.server.ts(0시·6시·12시·18시 자동 갱신)가 같이 쓴다. 네트워크·파일은 다루지 않는다
// 구역별 구현은 lib/shopBuild/ 아래에 있다. scripts가 Node로 바로 읽으므로 경로에 .ts를 붙인다
export { GAP, SHEET, PACKAGE_GID, noticeUrl, dayOfTs, ymd, plain, cardTables, announceOfUrl, type Notice, type CardTables } from "./shopBuild/common.ts";
export { BASE_SELECT_SCOPE, parseSelectNotices, paidSelectFromCsv, type SelectScopeDef } from "./shopBuild/select.ts";
export { parseJewelPackPeriods, packsFromPeriods, unionPacks, mergeJewelPacks, withPackEnds, jewelPacksFromCsv, selectPackSales, type PackPeriod } from "./shopBuild/jewelPacks.ts";
export { freeTickets } from "./shopBuild/tickets.ts";
export { gachaGroups, krDates, buildGachaItems, type UmapyoiGacha, type KrSpecial, type GachaGroup } from "./shopBuild/gacha.ts";
