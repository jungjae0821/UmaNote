import { getSkillIndex } from "@/lib/cardDetail";
import { logFailure } from "@/lib/fetchJson";

// 도감 검색창을 처음 누를 때 받는 스킬 → 카드 목록. 다른 화면과 함께 /api/revalidate가 비운다
export const revalidate = 21600;

export async function GET() {
  try {
    return Response.json(await getSkillIndex());
  } catch (err) {
    // 빌드 중에는 gametora가 막혀도 빌드를 멈추지 않는다. 그 밖에는 던져서 앞서 만든 목록을 계속 쓰게 한다
    if (process.env.NEXT_PHASE !== "phase-production-build") throw err;
    logFailure("스킬 검색 목록", err);
    return Response.json([]);
  }
}
