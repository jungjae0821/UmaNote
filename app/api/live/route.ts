import { diagnoseLive, getLiveStreams } from "@/lib/youtubeLive.server";

/** 공식 유튜브 채널에서 지금 방송 중인 라이브. 홈의 라이브 칸이 쓴다. ?why=1이면 서버가 받은 페이지의 모양을 보여 준다 */
export async function GET(req: Request) {
  if (new URL(req.url).searchParams.has("why")) {
    return Response.json(await diagnoseLive(), { headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(await getLiveStreams(), { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=60" } });
}
