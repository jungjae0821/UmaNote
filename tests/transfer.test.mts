import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  applyBundle,
  buildBundle,
  CODE_ALPHABET,
  CODE_LENGTH,
  normalizeCode,
  parseBundle,
  randomCode,
  summarizeBundle,
  TRANSFER_KEYS,
} from "../lib/transfer.ts";

test("옮기는 키는 각 모듈이 실제로 쓰는 키와 같다", () => {
  const files = ["lib/jewels.ts", "lib/wishlist.ts", "app/simulator/Simulator.tsx", "app/simulator/StepUpSimulator.tsx"];
  const source = files.map((f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8")).join("\n");
  for (const key of TRANSFER_KEYS) assert.ok(source.includes(`"${key}"`), `${key}를 쓰는 모듈이 없음`);
});

test("코드는 6자리이고 헷갈리는 글자를 쓰지 않는다", () => {
  for (let i = 0; i < 200; i++) {
    const c = randomCode();
    assert.equal(c.length, CODE_LENGTH);
    for (const ch of c) assert.ok(CODE_ALPHABET.includes(ch));
    assert.doesNotMatch(c, /[01IO]/);
  }
  assert.equal(randomCode(() => new Uint8Array([0, 31, 32, 255, 1, 2])), "2Z2Z34");
});

test("입력한 코드는 공백·하이픈·소문자를 정리하고 잘못된 글자는 거른다", () => {
  assert.equal(normalizeCode(" k7q-2mx "), "K7Q2MX");
  assert.equal(normalizeCode("K7Q2M"), null);
  assert.equal(normalizeCode("K7Q2M0"), null);
  assert.equal(normalizeCode("K7Q2MXX"), null);
});

test("묶고 풀면 같은 값이 되고, 묶음에 없는 키는 지운다", () => {
  const from = new Map<string, string>([
    ["umanote:calc:v1", '{"a":1}'],
    ["umanote:wish:v1", "[1,2,3]"],
    ["umanote:futures:v1", "필터는 옮기지 않음"],
  ]);
  const bundle = buildBundle((k) => from.get(k) ?? null, new Date("2026-12-11T00:00:00Z"));
  assert.deepEqual(Object.keys(bundle.data).sort(), ["umanote:calc:v1", "umanote:wish:v1"]);

  const parsed = parseBundle(JSON.parse(JSON.stringify(bundle)));
  assert.ok(parsed);
  const to = new Map<string, string>([
    ["umanote:sim:v2", "{}"],
    ["umanote:futures:v1", "이 기기 필터"],
  ]);
  applyBundle(parsed, { setItem: (k, v) => void to.set(k, v), removeItem: (k) => void to.delete(k) });
  assert.equal(to.get("umanote:calc:v1"), '{"a":1}');
  assert.equal(to.get("umanote:wish:v1"), "[1,2,3]");
  assert.equal(to.has("umanote:sim:v2"), false);
  assert.equal(to.get("umanote:futures:v1"), "이 기기 필터");
});

test("모르는 형식·키·값은 받지 않는다", () => {
  assert.equal(parseBundle(null), null);
  assert.equal(parseBundle({ app: "other", format: 1, createdAt: "", data: {} }), null);
  assert.equal(parseBundle({ app: "umanote", format: 2, createdAt: "", data: {} }), null);
  const p = parseBundle({ app: "umanote", format: 1, createdAt: "x", data: { "umanote:calc:v1": 3, "evil:key": "x", "umanote:wish:v1": "[]" } });
  assert.deepEqual(p?.data, { "umanote:wish:v1": "[]" });
});

test("확인 화면 요약", () => {
  const s = summarizeBundle({
    app: "umanote",
    format: 1,
    createdAt: "",
    data: { "umanote:wish:v1": "[{},{}]", "umanote:sim:v2": '{"1":{},"2":{},"3":{}}', "umanote:jewels:v1": "{}" },
  });
  assert.deepEqual(s, { calc: false, jewels: true, wish: 2, simBanners: 3, stepUp: false, empty: false });
  assert.equal(summarizeBundle({ app: "umanote", format: 1, createdAt: "", data: {} }).empty, true);
});
