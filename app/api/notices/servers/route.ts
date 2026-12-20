import { getServerNotices } from "@/lib/maintenanceStatus.server";

export const revalidate = 300;

/** 한국·일본서버의 최근 점검 공지. 홈의 서버 상태가 쓴다 */
export async function GET() {
  return Response.json(await getServerNotices());
}
