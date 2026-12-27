import { FEEDBACK_MAX_CHARS, feedbackConfigured, feedbackWithinLimit, notifyDiscord, storeFeedback } from "@/lib/feedback.server";

export const dynamic = "force-dynamic";

const FEEDBACK_MAX_BYTES = 16 * 1024;
const isJson = (req: Request) => /^application\/json\b/i.test(req.headers.get("content-type") ?? "");

/** 사이드바 "문의하기"에서 보낸 글을 받는다 */
export async function POST(request: Request) {
  if (!feedbackConfigured()) return Response.json({ ok: false, error: "지금은 문의를 받을 수 없습니다." }, { status: 503 });
  if (!isJson(request)) return Response.json({ ok: false, error: "요청 형식이 올바르지 않습니다." }, { status: 415 });
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > FEEDBACK_MAX_BYTES) {
    return Response.json({ ok: false, error: "내용이 너무 깁니다." }, { status: 413 });
  }
  const rawText = await request.text().catch(() => "");
  if (Buffer.byteLength(rawText, "utf8") > FEEDBACK_MAX_BYTES) {
    return Response.json({ ok: false, error: "내용이 너무 깁니다." }, { status: 413 });
  }
  let body: { text?: unknown; page?: unknown } | null = null;
  try {
    body = JSON.parse(rawText) as { text?: unknown; page?: unknown };
  } catch {}
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return Response.json({ ok: false, error: "내용을 적어 주세요." }, { status: 400 });
  if (text.length > FEEDBACK_MAX_CHARS) return Response.json({ ok: false, error: "내용이 너무 깁니다." }, { status: 413 });
  const page = typeof body?.page === "string" && body.page.startsWith("/") && !body.page.startsWith("//") ? body.page.slice(0, 200) : "/";
  const f = { text, page, at: new Date().toISOString() };
  try {
    if (!(await feedbackWithinLimit(request))) {
      return Response.json({ ok: false, error: "잠시 뒤 다시 보내 주세요." }, { status: 429 });
    }
    await storeFeedback(f);
  } catch (err) {
    console.warn("[umanote] 문의 저장 실패:", (err as Error).message);
    return Response.json({ ok: false, error: "보내지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 500 });
  }
  await notifyDiscord(f).catch((err) => console.warn("[umanote] 문의 디스코드 알림 실패:", (err as Error).message));
  return Response.json({ ok: true });
}
