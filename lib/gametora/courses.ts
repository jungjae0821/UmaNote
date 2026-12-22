// gametora 경기장 코스(챔미·리오히 상세의 코스 도식).
import "server-only";
import { unstable_cache } from "next/cache";
import { safe } from "../fetchJson";
import { load, REVALIDATE } from "./core";

// ── 코스 ─────────────────────────────────────────────

type Span = { start: number; end: number };

/** gametora racetracks의 코스 하나. 거리는 모두 출발점에서 잰 미터 */
export type Course = {
  id: number;
  length: number;
  /** 1 단거리, 2 마일, 3 중거리, 4 장거리 */
  distance: number;
  /** 1 우회전, 2 좌회전, 4 직선 */
  turn: number;
  /** 1 구분 없음, 2 내회전, 3 외회전, 4 외→내 */
  inout: number;
  /** 기준 스탯. 1 스피드 … 5 지능 */
  statThresholds: number[];
  corners: (Span & { number: number })[];
  /** frontType 1 홈 직선, 2 백 직선 */
  straights: (Span & { frontType: number })[];
  /** slope는 1/10000 % 단위. 양수가 오르막 */
  slopes: (Span & { slope: number })[];
  /** 0 초반, 1 중반, 2 종반, 3 라스트 스퍼트 */
  phases: (Span & { id: number })[];
  laps: (Span & { lap: number })[];
  positionKeepEnd: number;
  spurtStart?: { meters: number };
};

const coursesCore = unstable_cache(
  async (): Promise<Course[]> => {
    const tracks = await load<{ courses: Course[] }[]>("racetracks");
    return tracks.flatMap((t) =>
      t.courses.map((c) => ({
        id: c.id,
        length: c.length,
        distance: c.distance,
        turn: c.turn,
        inout: c.inout,
        statThresholds: c.statThresholds ?? [],
        corners: c.corners ?? [],
        straights: c.straights ?? [],
        slopes: c.slopes ?? [],
        phases: c.phases ?? [],
        laps: c.laps ?? [],
        positionKeepEnd: c.positionKeepEnd,
        spurtStart: c.spurtStart ? { meters: c.spurtStart.meters } : undefined,
      })),
    );
  },
  ["racetracks-v4"],
  { revalidate: REVALIDATE },
);
const getCourses = () => safe("gametora 경기장 코스", coursesCore, [] as Course[]);

export async function getCourse(id: number): Promise<Course | undefined> {
  return (await getCourses()).find((c) => c.id === id);
}
