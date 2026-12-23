import assert from "node:assert/strict";
import { test } from "node:test";
import { jpMaintenanceWindows } from "../lib/jpMaintenance.ts";
import { serverStatus } from "../lib/maintenanceStatus.ts";

const ts = (iso: string) => Math.floor(Date.parse(`${iso}+09:00`) / 1000);
const news = (title: string, message: string, post: string, announce_id = 3594) => ({ announce_id, title, message, post_at: ts(post) });
const status = (list: ReturnType<typeof news>[], at: string) => {
  const windows = jpMaintenanceWindows(list);
  return serverStatus(windows && { windows }, ts(at));
};

// 2026-12-07부터 이어진 긴급 점검 공지
const OUTAGE_TITLE = "12/7より実施中の緊急メンテナンスに関するお知らせ";
const OUTAGE = `<div>現在、12/23のサービス再開を目指して、復旧作業を進めております。\n作業の状況によってはサービス再開が遅れる場合がございます。\n今後の予定を考慮し、開催を終了いたします。\nサービス再開後の開催を予定しております。\n日程を調整して2/24までに全て開催予定です。</div>`;
const outage = (body = OUTAGE) => news(OUTAGE_TITLE, body, "2026-12-10T16:00:00");

test("긴급 점검 중이면 공지에 적힌 재개 목표일을 보여 준다", () => {
  assert.deepEqual(status([outage()], "2026-12-21T12:00:00"), {
    state: "maintenance",
    text: "오프라인 ~12/23",
    url: "https://umamusume.jp/news/detail?id=3594",
  });
  assert.equal(status([outage()], "2026-12-23T23:00:00").state, "maintenance");
});

test("재개 목표일이 지나도 종료 공지가 없으면 온라인으로 돌리지 않는다", () => {
  assert.equal(status([outage()], "2026-12-24T00:00:00").state, "overdue");
  assert.equal(status([outage()], "2027-01-05T00:00:00").state, "overdue");
});

test("재개 날짜가 미뤄지거나 시각이 정해지면 새 값을, 미정이면 미정을 쓴다", () => {
  const add = (t: string) => outage(`${OUTAGE}\n【12/23 10:00追記】\n${t}`);
  assert.equal(status([add("サービス再開は12/26を予定しております。")], "2026-12-24T09:00:00").text, "오프라인 ~12/26");
  assert.equal(status([add("12/23(水) 15:00頃にサービスを再開いたします。")], "2026-12-23T12:00:00").text, "오프라인 ~15:00");
  assert.equal(status([add("サービスの再開時期は未定です。")], "2026-12-24T09:00:00").text, "오프라인");
});

test("같은 글이나 따로 올린 글에 끝났다고 적히면 온라인", () => {
  assert.equal(status([outage(`${OUTAGE}\n【12/23 15:00追記】\nサービスを再開いたしました。`)], "2026-12-23T15:10:00").state, "none");
  const separate = news("サービス再開のお知らせ", "緊急メンテナンスは、12/23 15:00に終了いたしました。", "2026-12-23T15:05:00", 3600);
  assert.equal(status([separate, outage()], "2026-12-23T15:10:00").state, "none");
  // 재개 예고는 아직 끝난 것이 아니다
  const ahead = news("サービス再開予定のお知らせ", "12/23 15:00にサービスを再開いたします。", "2026-12-22T15:00:00", 3599);
  assert.equal(status([ahead, outage()], "2026-12-22T16:00:00").state, "maintenance");
});

// 2026-12-23 11:00 재개 때의 공지. 종료를 알리는 글은 따로 없었다
const PLAN = news(
  "12/23のサービス再開に向けた対応状況と、長期メンテナンスに伴うお詫び・補てんについて",
  "現在、【12/23 11:00ごろ】のサービス再開を予定しております。\nサービス再開後、対象のトレーナーのみなさまに、順次プレゼントにお送りいたします。\nサービス再開時から12/28 4:59までの期間を猶予期間といたします。\n※サービス再開後、12/24 4:59までに購入されたお客さま",
  "2026-12-22T18:00:00",
  3607,
);
const GIFT = news(
  "トレーナーの皆さまへ感謝のプレゼント！特別★3引換券プレゼント！",
  "このたびは、長期にわたるメンテナンスにより、ご不便をおかけしました。\n「特別★3引換券」をお贈りいたしました！",
  "2026-12-23T11:00:00",
  3617,
);

test("재개 시각이 보상 안내에 적히면 그 시각을 쓴다", () => {
  assert.equal(status([PLAN, outage()], "2026-12-23T10:00:00").text, "오프라인 ~11:00");
  assert.equal(status([PLAN, outage()], "2026-12-23T11:10:00").state, "overdue");
});

test("예고한 재개 시각 뒤에 점검 선물을 보냈다는 글이 올라오면 온라인", () => {
  assert.equal(status([GIFT, PLAN, outage()], "2026-12-23T11:10:00").text, "온라인");
  // 재개가 미뤄졌으면 선물 글이 있어도 새 시각까지 점검 중
  const delay = news("サービス再開時刻変更のお知らせ", "サービス再開は12/23 15:00を予定しております。", "2026-12-23T11:05:00", 3618);
  assert.equal(status([delay, GIFT, PLAN, outage()], "2026-12-23T11:10:00").text, "오프라인 ~15:00");
  // 재개 전에 올라온 선물 글은 재개로 보지 않는다
  assert.equal(status([{ ...GIFT, post_at: ts("2026-12-22T19:00:00") }, PLAN, outage()], "2026-12-23T10:00:00").state, "maintenance");
});

test("정기 점검은 기간을 읽고, 끝나면 종료 공지를 기다린다", () => {
  const body = "■メンテナンス期間<br>10/7（火） 0:00 ～ 6:00<br>■注意事項<br>メンテナンス中は、すべての機能がご利用になれません。";
  const n = news("10/7 メンテナンス実施のお知らせ", body, "2025-09-22T12:00:00", 2778);
  assert.equal(status([n], "2025-10-06T23:00:00").state, "none");
  assert.equal(status([n], "2025-10-07T03:00:00").text, "오프라인 ~06:00");
  assert.equal(status([n], "2025-10-07T06:30:00").state, "overdue");
  const done = { ...n, message: `${body}<br>【10/7 5:15追記】<br>本メンテナンスは、5:00に終了いたしました。` };
  assert.equal(status([done], "2025-10-07T05:20:00").state, "none");
});

test("끝이 안 적힌 점검과 자정을 넘기는 점검, 해를 넘기는 점검", () => {
  const php = news("PHPの脆弱性対応に伴うメンテナンスのお知らせ", "■メンテナンス期間\n11/19 23:00ごろ～\n■注意事項", "2026-11-19T18:00:00", 3555);
  assert.deepEqual(status([php], "2026-11-20T01:00:00").text, "오프라인");
  const [w] = jpMaintenanceWindows([news("メンテナンス実施のお知らせ", "■メンテナンス期間\n12/31 23:00 ～ 1/1 5:00", "2026-12-28T12:00:00")])!;
  assert.deepEqual([w.startTs, w.endTs], [ts("2026-12-31T23:00:00"), ts("2027-01-01T05:00:00")]);
});

test("일부 기능·고객지원 페이지 점검은 게임 점검으로 보지 않는다", () => {
  const body = "■メンテナンス期間\n11/19 23:00ごろ～";
  for (const title of [
    "ユーザーサポートページメンテナンスのお知らせ",
    "Facebookによるデータ連携機能メンテナンスのお知らせ",
    "6/29 [育成]機能メンテナンス実施のお知らせ",
    "4/7 一部ガチャの表示不具合に伴うメンテナンス実施のお知らせ",
  ]) {
    assert.deepEqual(jpMaintenanceWindows([news(title, body, "2026-11-19T18:00:00")]), [], title);
  }
});

test("점검 공지는 있는데 일정을 못 읽으면 확인 불가", () => {
  const n = news("緊急メンテナンスのお知らせ", "ただいまメンテナンスを実施しております。", "2026-12-07T10:00:00");
  assert.equal(status([n], "2026-12-07T11:00:00").state, "unknown");
});
