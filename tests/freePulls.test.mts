import assert from "node:assert/strict";
import { test } from "node:test";
import { plannerFreePulls } from "../lib/freePulls.ts";

// 일본 시각 12:00 = UTC 03:00. 무료 뽑기 하루는 일본 시각 05:00에 바뀐다
const jst = (iso: string) => Date.parse(`${iso}+09:00`) / 1000;
const banner = (id: string, campaigns: [number, string, string][]) =>
  `{"id":${id},"jpStartDate":${jst("2023-08-24T12:00:00")},"jpEndDate":${jst("2023-09-11T11:59:59")},"enStartDate":null,"enEndDate":null,"freePulls":${JSON.stringify(
    campaigns.map(([type, s, e]) => ({ freePullType: type, freePullStartDate: jst(s), freePullEndDate: jst(e) })),
  )}}`;

test("하루 횟수 × 무료 뽑기 날 수를 더하고, uma.guide ID를 gametora ID로 바꾼다", () => {
  const source = `const a=[${[
    banner("30151", [[10, "2023-02-24T12:00:00", "2023-03-08T04:59:59"]]),
    banner("30186", [[1, "2023-09-01T05:00:00", "2023-09-03T04:59:59"]]),
    banner('"30187_JP"', [[10, "2023-08-24T12:00:00", "2023-09-03T04:59:59"]]),
    banner("30190", []),
  ].join(",")}],Ct={30186:"30188",30187:"30189"};`;
  // 30151: 2/24~3/7 (12일) × 10, 30186→30188: 9/1~9/2 (2일), 30187_JP는 대응표 없이 그대로: 8/24~9/2 (10일) × 10
  assert.deepEqual(plannerFreePulls(source), { 30151: 120, 30188: 2, 30187: 100 });
});

test("하루 10연이 다른 픽업으로 이어지는 날은 한 번만 센다", () => {
  const source = `[${[
    banner("30060", [[10, "2021-12-27T12:00:00", "2021-12-31T11:59:59"]]),
    banner("30063", [[10, "2021-12-31T12:00:00", "2022-01-05T04:59:59"]]),
  ].join(",")}]`;
  // 12/27~12/31 5일, 이어진 12/31은 빼고 1/1~1/4 4일 → 50 + 40
  assert.deepEqual(plannerFreePulls(source), { 30060: 50, 30063: 40 });
});

test("배너 목록을 못 찾으면 실패로 알린다", () => {
  assert.throws(() => plannerFreePulls("export{}"));
});
