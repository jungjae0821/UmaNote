import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchJson, isNotFound } from "../lib/fetchJson.ts";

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
