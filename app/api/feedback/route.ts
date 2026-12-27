import { FEEDBACK_MAX_CHARS, feedbackConfigured, feedbackWithinLimit, notifyDiscord, storeFeedback } from "@/lib/feedback.server";

export const dynamic = "force-dynamic";

/** 사이드바 "문의하기"에서 보낸 글을 받는다 */
export async function POST(request: Request) {
  if (!feedbackConfigured()) return Response.json({ ok: false, error: "지금은 문의를 받을 수 없습니다." }, { status: 503 });
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 16 * 1024) {
    return Response.json({ ok: false, error: "내용이 너무 깁니다." }, { status: 413 });
  }
  const body = (await request.json().catch(() => null)) as { text?: unknown; page?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return Response.json({ ok: false, error: "내용을 적어 주세요." }, { status: 400 });
  if (text.length > FEEDBACK_MAX_CHARS) return Response.json({ ok: false, error: "내용이 너무 깁니다." }, { status: 413 });
  const page = typeof body?.page === "string" && body.page.startsWith("/") ? body.page.slice(0, 200) : "/";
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
