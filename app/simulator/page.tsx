import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { SimulatorScreen } from "./SimulatorScreen";

export const metadata: Metadata = pageMeta("가챠 시뮬레이터", "우마무스메 실제 픽업 배너와 제공 비율로 뽑기를 미리 돌려 봅니다.", "/simulator");
// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

export default function SimulatorPage() {
  return <SimulatorScreen lane="train" bannerId={null} />;
}
