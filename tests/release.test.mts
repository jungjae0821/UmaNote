import assert from "node:assert/strict";
import { test } from "node:test";
import type { Banner, Card } from "../lib/gametora.ts";
import { noonTimestamp } from "../lib/dates.ts";
import { krRelease, releaseState } from "../lib/release.ts";

const card = (releaseKr: number | null): Card => ({
  lane: "train",
  id: 1,
  charId: 1,
  name: "",
  title: "",
  rarity: 3,
  art: "",
  releaseKr,
  releaseJp: null,
  obtained: "gacha",
  urlName: "",
});

/** 그 날(일 번호) 한국 시간 hh:00 */
const at = (day: number, hour: number) => noonTimestamp(day) + (hour - 12) * 3600;
/** 그 날 기준으로 상태 판정 */
const stateAt = (r: ReturnType<typeof krRelease>, day: number, hour = 9) => releaseState(r, at(day, hour));

const banner = (start: number, end: number, estimated = false): Banner =>
  ({ lane: "train", start, end, startTs: noonTimestamp(start), endTs: noonTimestamp(end) - 1, estimated, pickups: [{ card: card(null), rate: 0, isNew: true }] }) as unknown as Banner;

test("출시일 전에는 예정, 출시일부터 첫 픽업 끝날 때까지 신규, 그 뒤엔 출시", () => {
  const r = krRelease(card(100), [banner(100, 110)]);
  assert.equal(stateAt(r, 99), "upcoming");
  assert.equal(stateAt(r, 100, 12), "new");
  assert.equal(stateAt(r, 110), "new");
  assert.equal(stateAt(r, 111), "released");
});

test("픽업이 열리는 시작일 정오에 예정을 떼고 신규를 붙인다", () => {
  for (const lane of ["train", "support"] as const) {
    const c = { ...card(100), lane };
    const r = krRelease(c, [{ ...banner(100, 110), lane, pickups: [{ card: c, rate: 0, isNew: true }] } as Banner]);
    assert.equal(stateAt(r, 100, 0), "upcoming");
    assert.equal(releaseState(r, at(100, 12) - 1), "upcoming");
    assert.equal(releaseState(r, at(100, 12)), "new");
  }
});

test("픽업 없는 카드는 출시일 0시부터 신규", () => {
  const r = krRelease(card(300), []);
  assert.equal(stateAt(r, 299, 23), "upcoming");
  assert.equal(stateAt(r, 300, 0), "new");
});

test("픽업이 닫히는 종료일 정오에 신규 딱지를 뗀다", () => {
  const r = krRelease(card(100), [banner(100, 110)]);
  assert.equal(releaseState(r, at(110, 12) - 1), "new");
  assert.equal(releaseState(r, at(110, 12)), "released");
  assert.equal(stateAt(r, 110, 18), "released");
});

test("gametora release_ko가 비어 있어도 가챠 일정이 시작되면 신규", () => {
  const r = krRelease(card(null), [banner(200, 210, true)]);
  assert.equal(r.day, 200);
  assert.equal(r.estimated, true);
  assert.equal(stateAt(r, 199), "upcoming");
  assert.equal(stateAt(r, 200, 13), "new");
});

test("픽업 배너 없는 카드는 출시 후 14일 동안 신규", () => {
  const r = krRelease(card(300), []);
  assert.equal(stateAt(r, 313, 23), "new");
  assert.equal(stateAt(r, 314, 0), "released");
});

test("일정이 전혀 없으면 예정", () => {
  assert.equal(stateAt(krRelease(card(null), []), 500), "upcoming");
});

test("픽업이 아니어도 배너에서 처음 풀에 들어온 카드는 그 픽업 시각에 출시", () => {
  const b = { ...banner(200, 210), pickups: [], debuts: [1] } as unknown as Banner;
  const r = krRelease(card(null), [b]);
  assert.equal(r.day, 200);
  assert.equal(stateAt(r, 200, 11), "upcoming");
  assert.equal(stateAt(r, 200, 12), "new");
});
