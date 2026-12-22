import assert from "node:assert/strict";
import { test } from "node:test";
import { dropStarted, parseWish, refreshWish, toggleWish, WISH_MAX, type WishBanner } from "../lib/wishlist.ts";

const wish = (id: number, startTs = id * 100, extra: Partial<WishBanner> = {}): WishBanner => ({
  id,
  lane: "train",
  name: `배너 ${id}`,
  start: id,
  end: id + 10,
  startTs,
  endTs: startTs + 1000,
  estimated: false,
  faces: [],
  ...extra,
});

test("parseWish는 모양이 맞는 항목만 남기고 같은 배너는 한 번만", () => {
  const raw = [wish(1), { id: 2, lane: "train" }, wish(1, 5), { ...wish(3), lane: "other" }, null, "x", { ...wish(4), faces: ["a", 1, "b", "c", "d"] }];
  const out = parseWish(raw);
  assert.deepEqual(
    out.map((w) => w.id),
    [1, 4],
  );
  assert.equal(out[0].startTs, 100);
  assert.deepEqual(out[1].faces, ["a", "b", "c"]);
  assert.deepEqual(parseWish(null), []);
  assert.deepEqual(parseWish({}), []);
});

test("toggleWish는 켜고 끈다", () => {
  const on = toggleWish([], wish(1));
  assert.deepEqual(
    on.map((w) => w.id),
    [1],
  );
  assert.deepEqual(toggleWish(on, wish(1)), []);
});

test("toggleWish는 상한을 넘으면 가장 먼저 끝나는 것을 밀어낸다", () => {
  let list: WishBanner[] = [];
  for (let i = 1; i <= WISH_MAX; i++) list = toggleWish(list, wish(i));
  const next = toggleWish(list, wish(999));
  assert.equal(next.length, WISH_MAX);
  assert.ok(!next.some((w) => w.id === 1));
  assert.ok(next.some((w) => w.id === 999));
});

test("refreshWish는 바뀐 배너만 고치고, 그대로면 같은 배열", () => {
  const list = [wish(1), wish(2)];
  assert.equal(refreshWish(list, [wish(1)]), list);
  const moved = refreshWish(list, [wish(2, 777, { estimated: true })]);
  assert.notEqual(moved, list);
  assert.equal(moved[1].startTs, 777);
  assert.equal(moved[0], list[0]);
});

test("dropStarted는 시작한 픽업만 빼고, 뺄 것이 없으면 같은 배열", () => {
  const list = [wish(1), wish(2), wish(3)];
  assert.deepEqual(
    dropStarted(list, 200).map((w) => w.id),
    [3],
  );
  assert.equal(dropStarted(list, 50), list);
});

test("toggleWish는 상한에서 가장 먼저 끝나는 픽업을 찜해도 그 픽업을 남긴다", () => {
  let list: WishBanner[] = [];
  for (let i = 1; i <= WISH_MAX; i++) list = toggleWish(list, wish(i));
  const next = toggleWish(list, wish(999, 1));
  assert.equal(next.length, WISH_MAX);
  assert.ok(next.some((w) => w.id === 999));
  assert.ok(!next.some((w) => w.id === 1));
});
