// 기기 간 데이터 옮기기. 한 기기에서 브라우저 저장값을 묶어 올리면 6자리 코드가 나오고,
// 다른 기기에서 그 코드를 넣으면 같은 값으로 바꾼다. 서버(Redis)에는 10분 동안만 두고 한 번 받으면 지운다

/** 옮기는 저장값. 화면 설정(필터·연출·사이드바)과 공지 열람 기록은 기기마다 따로 둔다.
 * 이름은 각 모듈의 키와 같아야 한다(tests/transfer.test.mts에서 확인) */
export const TRANSFER_KEYS = [
  "umanote:calc:v1", // 사료계산기 입력 (lib/jewels.ts CALC_KEY)
  "umanote:calc-summary:v1", // 홈 "내 쥬얼"·"찜한 픽업" 요약 (SUMMARY_KEY)
  "umanote:jewels:v1", // 보유 쥬얼과 입력 시각 (JEWELS_KEY)
  "umanote:wish:v1", // 찜한 픽업 (lib/wishlist.ts WISH_KEY)
  "umanote:sim:v2", // 가챠 시뮬레이터 기록 (app/simulator/Simulator.tsx)
  "umanote:stepup:v1", // 셀렉트 스텝업 기록 (app/simulator/StepUpSimulator.tsx)
] as const;

export type TransferKey = (typeof TRANSFER_KEYS)[number];
export type TransferBundle = { app: "umanote"; format: 1; createdAt: string; data: Partial<Record<TransferKey, string>> };

/** 묶음 전체 크기 상한(JSON 문자 수). 뽑기 기록이 아주 많아도 넘지 않을 만큼 */
export const TRANSFER_MAX_CHARS = 512 * 1024;
/** 코드 유효 시간(초) */
export const TRANSFER_TTL_SEC = 600;

/** 헷갈리는 0·O·1·I를 뺀 32자. 6자리면 약 10억 가지 */
export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;

export function randomCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  // 32는 256의 약수라 나머지 연산으로 골라도 치우치지 않는다
  return Array.from(random(CODE_LENGTH), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** 사용자가 친 코드를 정리한다: 공백·하이픈을 빼고 대문자로. 코드에 없는 글자가 섞이면 null */
export function normalizeCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s-]/g, "");
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}

/** 이 기기 저장값을 묶는다. 값은 다시 해석하지 않고 저장된 문자열 그대로 담는다 */
export function buildBundle(getItem: (key: string) => string | null, now = new Date()): TransferBundle {
  const data: TransferBundle["data"] = {};
  for (const key of TRANSFER_KEYS) {
    const v = getItem(key);
    if (v !== null) data[key] = v;
  }
  return { app: "umanote", format: 1, createdAt: now.toISOString(), data };
}

/** 받은 묶음을 그대로 믿지 않고 아는 키·문자열 값만 남긴다. 모양이 다르면 null */
export function parseBundle(input: unknown): TransferBundle | null {
  if (!input || typeof input !== "object") return null;
  const { app, format, createdAt, data } = input as Record<string, unknown>;
  if (app !== "umanote" || format !== 1 || typeof createdAt !== "string" || !data || typeof data !== "object") return null;
  const out: TransferBundle["data"] = {};
  for (const key of TRANSFER_KEYS) {
    const v = (data as Record<string, unknown>)[key];
    if (typeof v === "string") out[key] = v;
  }
  return { app, format, createdAt, data: out };
}

/** 이 기기를 받은 묶음과 같게 만든다. 묶음에 없는 키는 지워서 보낸 기기와 어긋나지 않게 한다 */
export function applyBundle(bundle: TransferBundle, storage: { setItem(k: string, v: string): void; removeItem(k: string): void }) {
  for (const key of TRANSFER_KEYS) {
    const v = bundle.data[key];
    if (v === undefined) storage.removeItem(key);
    else storage.setItem(key, v);
  }
}

export type BundleSummary = { calc: boolean; jewels: boolean; wish: number; simBanners: number; stepUp: boolean; empty: boolean };

const countOf = (raw: string | undefined, arrayOnly: boolean): number => {
  if (!raw) return 0;
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) return v.length;
    if (!arrayOnly && v && typeof v === "object") return Object.keys(v).length;
  } catch {}
  return 0;
};

/** 받기 전 확인 화면에 보여 줄 요약 */
export function summarizeBundle(bundle: TransferBundle): BundleSummary {
  const d = bundle.data;
  const s = {
    calc: d["umanote:calc:v1"] !== undefined,
    jewels: d["umanote:jewels:v1"] !== undefined,
    wish: countOf(d["umanote:wish:v1"], true),
    simBanners: countOf(d["umanote:sim:v2"], false),
    stepUp: d["umanote:stepup:v1"] !== undefined,
  };
  return { ...s, empty: !s.calc && !s.jewels && s.wish === 0 && s.simBanners === 0 && !s.stepUp };
}
