import "server-only";
import { unstable_cache } from "next/cache";
import { logFailure } from "./fetchJson";
import { plannerFreePulls, type FreePullTable } from "./freePulls";
import { JP_GACHA_TAG } from "./jpGacha.server";
import { fetchPlannerModules } from "./plannerSource";
import snapshot from "./data/freePulls.json";

const SNAPSHOT: FreePullTable = Object.fromEntries(Object.entries(snapshot).map(([id, n]) => [Number(id), n]));

const livePlannerFreePulls = unstable_cache(
  async (): Promise<FreePullTable> => {
    try {
      const { source } = await fetchPlannerModules();
      return plannerFreePulls(source);
    } catch (err) {
      logFailure("uma.guide 픽업 무료 뽑기 (저장된 값 사용)", err);
      return {};
    }
  },
  ["planner-free-pulls-v1"],
  // 일본서버 가챠 자료와 함께 한국시간 0시·6시·12시·18시에 갱신한다
  { revalidate: 21_600, tags: [JP_GACHA_TAG] },
);

/** gametora 배너 ID → 무료 뽑기 횟수. 최신 값을 못 읽으면 저장해 둔 값을 쓴다 */
export async function getFreePulls(): Promise<FreePullTable> {
  return { ...SNAPSHOT, ...(await livePlannerFreePulls()) };
}
