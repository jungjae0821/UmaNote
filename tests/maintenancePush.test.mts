import assert from "node:assert/strict";
import { test } from "node:test";
import { articleText, findSchedule, noticeKind, pushBody, pushMessage } from "../lib/maintenancePush.ts";

const TAIL = "자세한 내용은 공지를 확인해주세요.";

test("제목으로 무점검 업데이트·점검·임시 점검 공지만 고른다", () => {
  assert.equal(noticeKind("12월 13일(일) 점검 안내"), "maintenance");
  assert.equal(noticeKind("12월 3일(목) 무점검 업데이트 안내"), "noMaintenance");
  assert.equal(noticeKind("(추가) 12월 10일(목) 무점검 오류 수정 업데이트 안내"), "noMaintenance");
  assert.equal(noticeKind("11월 25일(수) 임시 점검 안내"), "emergency");
  assert.equal(noticeKind("11월 19일(목) PHP 보안 취약점 대응을 위한 임시 점검 안내"), "emergency");
  assert.equal(noticeKind("12월 13일(일) 업데이트 안내"), null);
  assert.equal(noticeKind("12월 13일(일) 점검 연장 안내"), null);
  assert.equal(noticeKind("11월 25일(수) 임시 점검 보상 안내"), null);
  assert.equal(noticeKind("(수정) 12월 스케줄 & 안내"), null);
});

const page = (lines: string[]) =>
  `<h3>[공지사항]12월 13일(일) 점검 안내</h3><div id="article" class="tx-content-container">` +
  lines.map((l) => `<p style="text-align: left;"><span>${l}</span></p>`).join("") +
  `</div>`;

test("점검 공지 본문에서 시작·끝 시각을 읽어 문구를 만든다", () => {
  const html = page([
    "12월 13일(일) 점검을 통해 업데이트가 진행될 예정입니다.",
    "<b>&lt; 12월 13일(일)<span> 점검</span> 안내 &gt;</b>",
    "<b><b>❖ 점검 일정</b></b>",
    "- 12월 13일(일) 12:00 ~ 16:00",
    "<b>❖ 적용 내용</b>",
  ]);
  const s = findSchedule(articleText(html));
  assert.deepEqual(s, { start: { month: 12, day: 13, hour: 12, minute: 0 }, end: { month: 12, day: 13, hour: 16, minute: 0 } });
  assert.equal(pushBody("maintenance", s, "12월 13일(일) 점검 안내"), `12월 13일 12시부터 16시까지 점검 예정입니다. ${TAIL}`);
  assert.equal(pushBody("emergency", s, ""), `12월 13일 12시부터 16시까지 점검 예정입니다. ${TAIL}`);
});

test("무점검 공지는 머리글 아래 일시를 쓰고, 앞 문단의 시각에 속지 않는다", () => {
  const html = page([
    "12월 10일(목) 18:30 무점검으로 오류 수정 업데이트가 진행될 예정입니다.",
    "❖ 무점검 업데이트 일정",
    "- 12월 10일(목) 19:00",
  ]);
  const s = findSchedule(articleText(html));
  assert.equal(pushBody("noMaintenance", s, ""), `12월 10일 19시에 무점검 업데이트 진행 예정입니다. ${TAIL}`);
});

test("분이 있으면 분까지, 날을 넘기면 끝 날짜도, 끝이 정해지지 않으면 완료 시까지로 쓴다", () => {
  const half = findSchedule("❖ 점검 일정\n- 11월 25일(수) 15:30 ~ 17:00");
  assert.equal(pushBody("emergency", half, ""), `11월 25일 15시 30분부터 17시까지 점검 예정입니다. ${TAIL}`);
  const overnight = findSchedule("❖ 점검 일정\n- 12월 31일(목) 23:00 ~ 1월 1일(금) 02:00");
  assert.equal(pushBody("maintenance", overnight, ""), `12월 31일 23시부터 1월 1일 2시까지 점검 예정입니다. ${TAIL}`);
  const open = findSchedule("❖ 점검 일정\n- 11월 19일(목) 23:00 ~ 완료 시까지");
  assert.equal(pushBody("emergency", open, ""), `11월 19일 23시부터 완료 시까지 점검 예정입니다. ${TAIL}`);
});

test("본문에서 일시를 못 읽으면 제목의 날짜만 쓴다", () => {
  assert.equal(findSchedule("내용이 바뀌었습니다"), null);
  assert.equal(pushBody("maintenance", null, "12월 13일(일) 점검 안내"), `12월 13일 점검 예정입니다. ${TAIL}`);
  assert.equal(pushBody("noMaintenance", null, "12월 3일(목) 무점검 업데이트 안내"), `12월 3일 무점검 업데이트 진행 예정입니다. ${TAIL}`);
});

test("제목은 고정 문구, 본문 앞에 종류를 붙인다", () => {
  const s = { start: { month: 12, day: 13, hour: 12, minute: 0 }, end: { month: 12, day: 13, hour: 16, minute: 0 } };
  assert.deepEqual(pushMessage("maintenance", s, ""), {
    title: "우마노트에서 알려드립니다.",
    body: `[점검 예정] 12월 13일 12시부터 16시까지 점검 예정입니다. ${TAIL}`,
  });
  assert.equal(pushMessage("emergency", s, "").body.startsWith("[임시 점검 예정] "), true);
  assert.equal(pushMessage("noMaintenance", s, "").body.startsWith("[무점검 업데이트 예정] 12월 13일 12시에"), true);
});
