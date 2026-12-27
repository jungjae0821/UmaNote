import { normalizeCode, parseBundle } from "@/lib/transfer";
import { takeBundle, transferConfigured, withinLimit } from "@/lib/transfer.server";

export const dynamic = "force-dynamic";

const isJson = (req: Request) => /^application\/json\b/i.test(req.headers.get("content-type") ?? "");

/** 받기: 코드를 받아 묶음을 돌려주고 서버에서는 지운다. 코드가 주소에 남지 않게 POST로 받는다 */
export async function POST(request: Request) {
  if (!transferConfigured()) return Response.json({ ok: false, error: "데이터 옮기기가 아직 설정되지 않았습니다." }, { status: 503 });
  if (!isJson(request)) return Response.json({ ok: false, error: "요청 형식이 올바르지 않습니다." }, { status: 415 });
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? normalizeCode(body.code) : null;
  if (!code) return Response.json({ ok: false, error: "코드 6자리를 확인해 주세요." }, { status: 400 });
  try {
    if (!(await withinLimit(request, "claim", 20))) return Response.json({ ok: false, error: "시도가 너무 많습니다. 10분 뒤 다시 시도해 주세요." }, { status: 429 });
    const raw = await takeBundle(code);
    let parsed: unknown = null;
    try {
      parsed = raw === null ? null : JSON.parse(raw);
    } catch {}
    const bundle = parseBundle(parsed);
    if (!bundle) return Response.json({ ok: false, error: "코드가 없거나 시간이 지났습니다. 보내는 기기에서 새 코드를 만들어 주세요." }, { status: 404 });
    return Response.json({ ok: true, bundle });
  } catch (err) {
    console.warn("[umanote] 데이터 옮기기 받기 실패:", (err as Error).message);
    return Response.json({ ok: false, error: "데이터를 받지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 500 });
  }
}
