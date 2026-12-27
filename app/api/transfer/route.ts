import { parseBundle, TRANSFER_MAX_CHARS, TRANSFER_TTL_SEC } from "@/lib/transfer";
import { storeBundle, transferConfigured, withinLimit } from "@/lib/transfer.server";

export const dynamic = "force-dynamic";

const isJson = (req: Request) => /^application\/json\b/i.test(req.headers.get("content-type") ?? "");

/** 보내기: 이 기기 저장값 묶음을 받아 6자리 코드를 돌려준다 */
export async function POST(request: Request) {
  if (!transferConfigured()) return Response.json({ ok: false, error: "데이터 옮기기가 아직 설정되지 않았습니다." }, { status: 503 });
  if (!isJson(request)) return Response.json({ ok: false, error: "요청 형식이 올바르지 않습니다." }, { status: 415 });
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > TRANSFER_MAX_CHARS) {
    return Response.json({ ok: false, error: "옮길 데이터가 너무 큽니다." }, { status: 413 });
  }
  const text = await request.text().catch(() => "");
  if (Buffer.byteLength(text, "utf8") > TRANSFER_MAX_CHARS) {
    return Response.json({ ok: false, error: "옮길 데이터가 너무 큽니다." }, { status: 413 });
  }
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {}
  const bundle = parseBundle(raw);
  if (!bundle) return Response.json({ ok: false, error: "데이터 형식이 올바르지 않습니다." }, { status: 400 });
  try {
    if (!(await withinLimit(request, "create", 10))) return Response.json({ ok: false, error: "코드를 너무 많이 만들었습니다. 10분 뒤 다시 시도해 주세요." }, { status: 429 });
    const code = await storeBundle(JSON.stringify(bundle));
    return Response.json({ ok: true, code, expiresInSec: TRANSFER_TTL_SEC });
  } catch (err) {
    console.warn("[umanote] 데이터 옮기기 저장 실패:", (err as Error).message);
    return Response.json({ ok: false, error: "코드를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 500 });
  }
}
