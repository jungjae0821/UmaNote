import { getLiveStreams } from "@/lib/youtubeLive.server";

export const revalidate = 120;

/** 공식 유튜브 채널에서 지금 방송 중인 라이브. 홈의 라이브 칸이 쓴다 */
export async function GET() {
  return Response.json(await getLiveStreams());
}
