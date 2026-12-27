import { test } from "node:test";
import assert from "node:assert/strict";
import { readStored, readStoredJson, writeStored, writeStoredJson } from "../lib/storage.ts";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
}

test("JSON 저장·읽기·지우기", () => {
  const s = memoryStorage();
  (globalThis as { localStorage?: unknown }).localStorage = s;
  try {
    writeStoredJson("k", { a: 1 });
    assert.equal(s.m.get("k"), '{"a":1}');
    assert.deepEqual(readStoredJson("k", (v) => v, null), { a: 1 });
    writeStoredJson("k", null);
    assert.equal(s.m.has("k"), false);
    // 값이 없으면 parse(null)
    assert.equal(readStoredJson("k", (v) => (v === null ? "없음" : "있음"), "대체"), "없음");
    // 깨진 JSON·parse가 던지면 대체 값
    s.m.set("k", "{");
    assert.equal(readStoredJson("k", () => "ok", "대체"), "대체");
    s.m.set("k", "1");
    assert.equal(readStoredJson("k", () => { throw new Error("x"); }, "대체"), "대체");
    writeStored("t", "1");
    assert.equal(readStored("t"), "1");
    writeStored("t", null);
    assert.equal(readStored("t"), null);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("저장소를 못 쓰면 읽기는 대체 값, 쓰기는 조용히 넘어간다", () => {
  const boom = () => { throw new Error("SecurityError"); };
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: boom, setItem: boom, removeItem: boom };
  try {
    assert.equal(readStored("k"), null);
    assert.equal(readStoredJson("k", () => 1, 0), 0);
    assert.doesNotThrow(() => writeStored("k", "v"));
    assert.doesNotThrow(() => writeStoredJson("k", { a: 1 }));
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("저장소에 못 쓴 값은 이번 방문 동안 다시 읽힌다", () => {
  const m = new Map<string, string>([["w", '["old"]']]);
  const full = () => { throw new Error("QuotaExceededError"); };
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: full, removeItem: full };
  try {
    assert.deepEqual(readStoredJson("w", (v) => v, null), ["old"]);
    assert.equal(writeStoredJson("w", ["new"]), false);
    // 쓰기에 실패해도 예전 값으로 되돌아가지 않는다
    assert.deepEqual(readStoredJson("w", (v) => v, null), ["new"]);
    assert.equal(writeStored("w", null), false);
    assert.equal(readStored("w"), null);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});
