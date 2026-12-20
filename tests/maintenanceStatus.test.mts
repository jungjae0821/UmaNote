import assert from "node:assert/strict";
import { test } from "node:test";
import { articleText, findSchedule } from "../lib/maintenancePush.ts";
import { isOpenMaintenanceNotice, maintenanceWindow, openMaintenancePosts, serverStatus } from "../lib/maintenanceStatus.ts";

const ts = (iso: string) => Math.floor(Date.parse(`${iso}+09:00`) / 1000);
const URL = "https://m.cafe.daum.net/umamusume-kor/Z4os/815";

test("[완료]가 붙지 않은 점검·임시 점검 공지만 후보로 고른다", () => {
  assert.equal(isOpenMaintenanceNotice("12월 13일(일) 점검 안내"), true);
  assert.equal(isOpenMaintenanceNotice("11월 25일(수) 임시 점검 안내"), true);
  assert.equal(isOpenMaintenanceNotice("11월 19일(목) 점검 안내 [완료]"), false);
  assert.equal(isOpenMaintenanceNotice("12월 3일(목) 무점검 업데이트 안내"), false);
  assert.equal(isOpenMaintenanceNotice("(수정) 12월 스케줄"), false);
});

test("취소선으로 지운 예전 끝 시각은 건너뛰고 고친 시각을 읽는다", () => {
  const html = `<div id="article"><p>❖ 점검 일정</p><p>- 11월 19일(목) 12:00 ~ <span><s>15:00</s></span> 13:40</p></div>`;
  const w = maintenanceWindow(findSchedule(articleText(html)), "2026-11-18", URL);
  assert.deepEqual(w, { startTs: ts("2026-11-19T12:00:00"), endTs: ts("2026-11-19T13:40:00"), url: URL });
});

test("12월 글이 1월 점검을 말하면 다음 해로, 날을 넘기는 점검은 끝도 다음 날로 잡는다", () => {
  const jan = findSchedule("❖ 점검 일정\n- 1월 2일(토) 12:00 ~ 16:00");
  assert.equal(maintenanceWindow(jan, "2026-12-30", URL)?.startTs, ts("2027-01-02T12:00:00"));
  const overnight = findSchedule("❖ 점검 일정\n- 12월 31일(목) 23:00 ~ 1월 1일(금) 02:00");
  assert.equal(maintenanceWindow(overnight, "2026-12-28", URL)?.endTs, ts("2027-01-01T02:00:00"));
  assert.equal(maintenanceWindow(null, "2026-12-28", URL), null);
});

test("점검 중이면 끝 시각, 당일 시작 전이면 시작 시각을 붙인다", () => {
  const w = { startTs: ts("2026-12-13T12:00:00"), endTs: ts("2026-12-13T16:00:00"), url: URL };
  const at = (iso: string) => serverStatus({ windows: [w] }, ts(iso));
  assert.deepEqual(at("2026-12-12T23:00:00"), { state: "none", text: "온라인", url: null });
  assert.deepEqual(at("2026-12-13T09:00:00"), { state: "none", text: "온라인 · 오늘 12:00 점검", url: URL });
  assert.deepEqual(at("2026-12-13T12:00:00"), { state: "maintenance", text: "오프라인 ~16:00", url: URL });
});

test("끝 시각이 지났는데 [완료]가 없으면 사흘 동안 종료 미확인", () => {
  const w = { startTs: ts("2026-12-13T12:00:00"), endTs: ts("2026-12-13T16:00:00"), url: URL };
  assert.equal(serverStatus({ windows: [w] }, ts("2026-12-13T16:00:00")).state, "overdue");
  assert.equal(serverStatus({ windows: [w] }, ts("2026-12-16T16:00:00")).state, "none");
});

test("끝이 정해지지 않은 점검은 12시간까지 점검 중, 그 뒤에는 종료 미확인", () => {
  const w = maintenanceWindow(findSchedule("❖ 점검 일정\n- 11월 19일(목) 23:00 ~ 완료 시까지"), "2026-11-19", URL)!;
  const at = (iso: string) => serverStatus({ windows: [w] }, ts(iso));
  assert.equal(at("2026-11-20T02:00:00").text, "오프라인");
  assert.equal(at("2026-11-20T11:00:00").state, "overdue");
});

test("따로 올라온 연장 안내는 원래 점검이 끝나기 전까지만 보고, 더 늦은 끝 시각을 쓴다", () => {
  const ext = { dataid: 2, title: "12월 13일(일) 점검 연장 안내" };
  const open = { dataid: 1, title: "12월 13일(일) 점검 안내" };
  const reward = { dataid: 3, title: "점검 연장 보상 안내" };
  assert.deepEqual(openMaintenancePosts([open, reward, ext]).map((p) => p.dataid), [2, 1]);
  assert.deepEqual(openMaintenancePosts([{ ...open, title: `${open.title} [완료]` }, ext]), []);
  const start = ts("2026-12-13T12:00:00");
  const windows = [ts("2026-12-13T16:00:00"), ts("2026-12-13T18:00:00")].map((endTs) => ({ startTs: start, endTs, url: URL }));
  assert.equal(serverStatus({ windows }, ts("2026-12-13T15:00:00")).text, "오프라인 ~18:00");
  assert.equal(serverStatus({ windows }, ts("2026-12-13T17:00:00")).state, "maintenance");
});

test("공지를 못 읽으면 온라인이 아니라 확인 불가", () => {
  assert.equal(serverStatus(null, ts("2026-12-13T12:00:00")).text, "확인 불가");
  assert.equal(serverStatus({ windows: [] }, ts("2026-12-13T12:00:00")).text, "온라인");
});
