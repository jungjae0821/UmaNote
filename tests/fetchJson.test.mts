import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchJson, fetchJsonNoStore, fetchTextNoStore, isNotFound, safe } from "../lib/fetchJson.ts";

test("404 응답은 isNotFound로 구분된다 (프로필이 없는 캐릭터)", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => new Response("", { status: 404 })) as typeof fetch;
  try {
    await assert.rejects(fetchJson("https://example.test/character/9002", 60), (err) => isNotFound(err));
  } finally {
    globalThis.fetch = orig;
  }
});

test("404가 아닌 오류와 일반 오류는 isNotFound가 아니다", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => new Response("", { status: 500 })) as typeof fetch;
  try {
    await assert.rejects(fetchJson("https://example.test/x", 60), (err) => !isNotFound(err));
  } finally {
    globalThis.fetch = orig;
  }
  assert.equal(isNotFound(new Error("boom")), false);
});

test("캐시 없이 받는 함수는 no-store로 요청하고 실패하면 HttpError를 던진다", async () => {
  const orig = globalThis.fetch;
  const seen: (RequestInit | undefined)[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push(init);
    return url.endsWith("/missing") ? new Response("", { status: 404 }) : new Response('{"a":1}', { status: 200 });
  }) as typeof fetch;
  try {
    assert.deepEqual(await fetchJsonNoStore("https://example.test/ok"), { a: 1 });
    assert.equal(await fetchTextNoStore("https://example.test/ok"), '{"a":1}');
    await assert.rejects(fetchJsonNoStore("https://example.test/missing"), (err) => isNotFound(err));
    await assert.rejects(fetchTextNoStore("https://example.test/missing"), (err) => isNotFound(err));
    assert.ok(seen.every((i) => i?.cache === "no-store"));
  } finally {
    globalThis.fetch = orig;
  }
});

test("safe는 실패하면 대체 값을 준다", async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await safe("x", async () => 1, 0), 1);
    assert.equal(await safe("x", async () => { throw new Error("boom"); }, 0), 0);
  } finally {
    console.warn = warn;
  }
});
