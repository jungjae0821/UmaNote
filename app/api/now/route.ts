// 서버 시각(유닉스 밀리초). 브라우저 시계가 틀려도 픽업·이벤트 시작·종료를 한국서버 기준으로 판정하도록 lib/serverClock이 읽는다
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
