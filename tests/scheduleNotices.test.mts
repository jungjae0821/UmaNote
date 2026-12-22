import assert from "node:assert/strict";
import { test } from "node:test";
import type { OfficialNotice } from "../lib/jpGacha.ts";
import { extendedGachaEnds, movedEvents, scheduleChanges, type NoticeEvent, type NoticeGacha } from "../lib/scheduleNotices.ts";

const at = (y: number, m: number, d: number, h = 12, mi = 0, s = 0) => Date.UTC(y, m - 1, d, h - 9, mi, s) / 1000;
const end = (y: number, m: number, d: number) => at(y, m, d, 11, 59, 59);
const notice = (announce_id: number, title: string, message: string, post_at: number): OfficialNotice => ({ announce_id, title, message, post_at });
const day = (v: number | undefined) => (v === undefined ? undefined : new Date((v + 32400) * 1000).toISOString().slice(0, 16));

// 실제 공지(3547·3567·3561)의 형식
const taktMsg = (until: string) => `「デアリングタクト登場! プレミアム プリティーダービーガチャ」と「セレクトピックアップ サポートカードガチャ」を開催！<br>「ピックアップ プリティーダービーガチャ」とは異なります。<h2 class="heading">開催期間</h2>デアリングタクト登場! プレミアム プリティーダービーガチャ<br>11/16 12:00 ～ ${until} 11:59<br><br>セレクトピックアップ サポートカードガチャ<br>11/16 12:00 ～ 11/30 11:59<br>`;
const takt = notice(3547, "育成ウマ娘が新登場！", taktMsg("12/21"), at(2026, 11, 16));
const xmas = notice(3567, "育成ウマ娘&サポートカード新登場！ピックアップガチャ開催！", `「ピックアップ プリティーダービーガチャ」と「ピックアップ サポートカードガチャ」が開催しました。<h2>ピックアップガチャ開催期間</h2>11/30 12:00 ～ 12/11 11:59<br>`, at(2026, 11, 30));
const oguri = notice(3561, "オグリキャップ リバイバルピックアップ", `「オグリキャップ リバイバルピックアップ プリティーダービーガチャ」（略称：「オグリキャップ リバイバルガチャ」）が開催しました。<h2>ピックアップガチャ開催期間</h2>11/30 12:00 ～ 12/21 11:59<br>`, at(2026, 11, 30));
const gachas: NoticeGacha[] = [
  { id: 30484, lane: "train", start: at(2026, 11, 16), end: end(2026, 12, 21), announce: 3547, pending: true },
  { id: 30486, lane: "train", start: at(2026, 11, 30), end: end(2026, 12, 11), announce: 3567, pending: true },
  { id: 30487, lane: "support", start: at(2026, 11, 30), end: end(2026, 12, 11), announce: 3567, pending: true },
  { id: 30490, lane: "train", start: at(2026, 11, 30), end: end(2026, 12, 21), announce: 3561, pending: true },
];
const open = [takt, xmas, oguri];
const LIST = "・「デアリングタクト登場! プレミアム プリティーダービーガチャ」<br>・「オグリキャップ リバイバルピックアップ プリティーダービーガチャ」<br>・「ピックアップ プリティーダービーガチャ」<br>・「ピックアップ サポートカードガチャ」";
const ends = (...n: OfficialNotice[]) => Object.fromEntries(Object.entries(extendedGachaEnds([...open.filter((o) => !n.some((x) => x.announce_id === o.announce_id)), ...n], gachas)).map(([k, v]) => [k, day(v)]));
const ALL = (d: string) => ({ 30484: d, 30486: d, 30487: d, 30490: d });

test("바뀐 것이 없거나 날짜 없이 연장만 예고하면 그대로 둔다", () => {
  assert.deepEqual(ends(), {});
  assert.deepEqual(ends(notice(3594, "緊急メンテナンスに関するお知らせ", `以下のガチャは、開催期間の延長を予定しております。<br>${LIST}`, at(2026, 12, 10))), {});
});

test("개최 공지의 기간을 고치면 이름이 맞는 가챠만 바꾼다", () => {
  assert.deepEqual(ends({ ...takt, message: taktMsg("1/11") }), { 30484: "2027-01-11T11:59" });
});

// 실제 공지(3562)의 형식
test("개최 공지의 기간 앞에 고침 안내가 끼어 있어도 새 기간을 읽는다", () => {
  const n = notice(3562, "★3確定クリスマスガチャ開催！", "★3確定クリスマスガチャが開催しました。<h2>開催期間</h2>【2026/12/22 18:00追記】<br>★3確定クリスマスガチャの開催期間を延長しました。<br>11/30 12:00 ～ 1/12 11:59&nbsp;<h2>育成ウマ娘</h2>", at(2026, 11, 30));
  const g: NoticeGacha = { id: 50253, lane: "train", start: at(2026, 11, 30), end: end(2026, 12, 11), announce: 3562, pending: true };
  assert.equal(day(extendedGachaEnds([n], [g])[50253]), "2027-01-12T11:59");
});

test("따로 올린 연장 공지에서 이름과 새 종료일을 짝짓는다", () => {
  const t = at(2026, 12, 23);
  assert.deepEqual(ends(notice(1, "ガチャ開催期間の延長について", `以下のガチャは、開催期間を1/18 11:59まで延長いたします。<br>${LIST}`, t)), ALL("2027-01-18T11:59"));
  assert.deepEqual(ends(notice(1, "ガチャ開催期間の延長について", `${LIST}<br>■延長後<br>開催期間：12/23 12:00 ～ 1/18 11:59`, t)), ALL("2027-01-18T11:59"));
  assert.deepEqual(
    ends(notice(1, "お知らせ", "「オグリキャップ リバイバルガチャ」の開催期間を延長しました。<br>■延長前<br>12/21 11:59まで<br>■延長後<br>1/11 11:59まで", t)),
    { 30490: "2027-01-11T11:59" },
  );
});

// 실제 공지(3607)의 형식
test("날짜가 제목이고 가챠 이름이 그 아래에 적힌 공지는 아래 이름과 짝짓는다", () => {
  const intro = "ガチャの開催期間について<br>以下のガチャの開催期間を延長いたします。あわせて、対象のガチャに関連する「ウマ娘ストーリー解放キャンペーン」の開催期間も、それぞれ延長いたします。<br>";
  const t = at(2026, 12, 22, 18);
  const n = notice(3607, "長期メンテナンスに伴うお詫び・補てんについて", `${intro}<h3>2027/1/12 11:59まで</h3>${LIST}<br><h3>2027/1/21 11:59まで</h3>・「トゥインクルコレクション プリティーダービーガチャ」<br>※12/1に開催したガチャが対象です。`, t);
  assert.deepEqual(ends(n), ALL("2027-01-12T11:59"));
  assert.deepEqual(scheduleChanges(n).map((c) => [c.names.length, day(c.end)]), [[4, "2027-01-12T11:59"], [1, "2027-01-21T11:59"]]);
});

test("이름 아래에 날짜만 적힌 묶음이 이어져도 위의 이름과 짝짓는다", () => {
  const n = notice(1, "ガチャ開催期間の延長について", "・「オグリキャップ リバイバルガチャ」<br>1/11 11:59まで<br>・「ピックアップ プリティーダービーガチャ」<br>1/18 11:59まで", at(2026, 12, 23));
  assert.deepEqual(ends(n), { 30486: "2027-01-18T11:59", 30490: "2027-01-11T11:59" });
});

test("재개최·상품 판매 기간·방송 요약의 날짜는 가챠 연장으로 읽지 않는다", () => {
  const t = at(2026, 12, 23);
  assert.deepEqual(ends(notice(1, "ガチャの再開催につきまして", "「ピックアップ プリティーダービーガチャ」<br>■ガチャ再開催期間<br>1/17 12:00 ～ 1/24 11:59", t)), {});
  assert.deepEqual(ends(notice(1, "販売期間延長", "「ピックアップ プリティーダービーガチャ」<br>販売期間<br>1/17 12:00 ～ 1/24 11:59", t)), {});
  assert.deepEqual(scheduleChanges(notice(1, "「ぱかライブTV' #10」発表まとめ！", "延長<br>「ピックアップ プリティーダービーガチャ」<br>1/17 12:00 ～ 1/24 11:59", t)), []);
});

const legend: NoticeEvent = {
  key: "legend-144", kind: "legend", name: null, start: at(2026, 12, 6), end: at(2026, 12, 12, 4, 59, 59),
  races: [
    { name: "サトノダイヤモンド", start: at(2026, 12, 6), end: at(2026, 12, 9, 4, 59, 59) },
    { name: "キタサンブラック", start: at(2026, 12, 9, 5), end: at(2026, 12, 12, 4, 59, 59) },
  ],
};
const masters: NoticeEvent = { key: "masters-10", kind: "masters", name: "マスターズチャレンジ", start: at(2026, 11, 30), end: end(2027, 2, 24) };
const legendMsg = (a: string, b: string) => `開催期間<br>${a}<br>${b}<br>主な報酬<br>・[花形]サトノダイヤモンドのピース<br>・[真打]キタサンブラックのピース`;

test("레전드 레이스가 다시 열리면 상대별 기간까지 옮긴다", () => {
  const t = at(2026, 12, 26);
  const want = { start: at(2026, 12, 26), end: at(2027, 1, 1, 4, 59, 59), races: [{ start: at(2026, 12, 26), end: at(2026, 12, 29, 4, 59, 59) }, { start: at(2026, 12, 29, 5), end: at(2027, 1, 1, 4, 59, 59) }] };
  const old = notice(3578, "レジェンドレース開催！", legendMsg("12/6 12:00 ～ 12/9 4:59", "12/9 5:00 ～ 12/12 4:59"), at(2026, 12, 6));
  assert.deepEqual(movedEvents([old], [legend, masters]), {});
  assert.deepEqual(movedEvents([old, notice(2, "レジェンドレース開催！", legendMsg("12/26 12:00 ～ 12/29 4:59", "12/29 5:00 ～ 1/1 4:59"), t)], [legend]), { "legend-144": want });
  assert.deepEqual(
    movedEvents([notice(3, "イベントの日程について", "▼レジェンドレース「VSサトノダイヤモンド」<br>12/26 12:00 ～ 12/29 4:59<br>▼レジェンドレース「VSキタサンブラック」<br>12/29 5:00 ～ 1/1 4:59", t)], [legend]),
    { "legend-144": want },
  );
});

test("되풀이되는 이벤트는 시작일이 같은 회차의 종료일만 바꾼다", () => {
  const n = (period: string) => notice(4, "イベント「マスターズチャレンジ」期間限定レース開催中！", `開催期間<br>${period}`, at(2026, 11, 30));
  assert.equal(day(movedEvents([n("11/30 12:00 ～ 3/10 11:59")], [masters])["masters-10"]?.end), "2027-03-10T11:59");
  assert.deepEqual(movedEvents([n("12/20 12:00 ～ 3/10 11:59")], [masters]), {}, "다른 회차일 수 있다");
});
