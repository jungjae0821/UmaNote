import type { Metadata } from "next";
import { SimulatorScreen } from "./SimulatorScreen";

export const metadata: Metadata = { title: "뽑기 시뮬레이터" };
// 날짜·픽업이 바뀌는 한국시간 0시·12시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 43200;

export default function SimulatorPage() {
  return <SimulatorScreen lane="train" bannerId={null} />;
}
