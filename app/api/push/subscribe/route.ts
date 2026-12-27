import { cleanSubscription, pushConfigured, removeSubscription, saveSubscription } from "@/lib/push.server";
import { withinRateLimit } from "@/lib/redis.server";

export const dynamic = "force-dynamic";

const isJson = (req: Request) => /^application\/json\b/i.test(req.headers.get("content-type") ?? "");

/** 알림 켜기: 브라우저가 만든 푸시 구독을 저장한다 */
export async function POST(request: Request) {
  if (!pushConfigured()) return Response.json({ ok: false, error: "알림 기능이 아직 설정되지 않았습니다" }, { status: 503 });
  if (!isJson(request)) return Response.json({ ok: false }, { status: 415 });
  const sub = cleanSubscription(await request.json().catch(() => null));
  if (!sub) return Response.json({ ok: false }, { status: 400 });
  if (!(await withinRateLimit(request, "push-subscribe", 10, 600))) return Response.json({ ok: false, error: "잠시 뒤 다시 시도해 주세요" }, { status: 429 });
  if (!(await saveSubscription(sub))) return Response.json({ ok: false, error: "알림 신청이 가득 찼습니다" }, { status: 503 });
  return Response.json({ ok: true });
}

/** 알림 끄기: 엔드포인트만 받아 지운다 */
export async function DELETE(request: Request) {
  if (!pushConfigured()) return Response.json({ ok: false }, { status: 503 });
  if (!isJson(request)) return Response.json({ ok: false }, { status: 415 });
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string" || body.endpoint.length > 1000) return Response.json({ ok: false }, { status: 400 });
  if (!(await withinRateLimit(request, "push-unsubscribe", 20, 600))) return Response.json({ ok: false }, { status: 429 });
  await removeSubscription(body.endpoint);
  return Response.json({ ok: true });
}
