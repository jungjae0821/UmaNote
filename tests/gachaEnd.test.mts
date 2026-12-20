import assert from "node:assert/strict";
import { test } from "node:test";
import { endText, isEndUndecided, pickEnd } from "../lib/gachaEnd.ts";
import { mergeJpBanners, type JpRawBanner, type OfficialGacha, type UmapyoiGacha } from "../lib/jpGacha.ts";

const START = Date.UTC(2026, 10, 16, 3) / 1000;
const OLD = Date.UTC(2026, 11, 21, 2, 59, 59) / 1000;
const NEW = Date.UTC(2027, 0, 11, 2, 59, 59) / 1000;
const ID = 30484;

const merge = (gt: number, up: number, of?: number) =>
  mergeJpBanners({
    gametora: { train: [{ id: ID, start: START, end: gt, lineup: {}, pickups: [[107401, 7500, true]] } as JpRawBanner], support: [] },
    umapyoi: [{ id: ID, type: 3, card_type: "Outfit", start_date: START, end_date: up, image_url: null } as UmapyoiGacha],
    official: of === undefined ? [] : [{ id: ID, lane: "train", start: START, end: of, select: false, art: "", pickups: [], noticeId: 1 } as OfficialGacha],
  })[0].end;

test("연장 예정 가챠는 새 종료일이 들어오기 전까지 미정이다", () => {
  assert.equal(merge(OLD, OLD, OLD), OLD);
  assert.equal(isEndUndecided(ID, OLD), true);
  assert.equal(isEndUndecided(ID, 2_145_000_000), true, "자리표시 날짜는 새 종료일이 아니다");
  assert.equal(endText(true, "4. 10."), "미정");
});

test("어느 출처든 새 종료일을 먼저 올리면 그 값을 쓰고 미정을 푼다", () => {
  for (const end of [merge(NEW, OLD, OLD), merge(OLD, NEW, OLD), merge(OLD, OLD, NEW)]) {
    assert.equal(end, NEW);
    assert.equal(isEndUndecided(ID, end), false);
  }
});

test("연장 대상이 아닌 가챠는 원래대로 앞 출처의 종료일을 쓴다", () => {
  assert.equal(isEndUndecided(30480, OLD), false);
  assert.equal(pickEnd(30480, OLD, NEW), OLD);
});
