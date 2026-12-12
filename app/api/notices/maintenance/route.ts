import { getMaintenanceWindows } from "@/lib/maintenanceStatus.server";

export const revalidate = 300;

/** 최근 점검 공지의 점검 시간대. 홈 제목 줄의 점검 칩이 쓴다 */
export async function GET() {
  return Response.json(await getMaintenanceWindows());
}
