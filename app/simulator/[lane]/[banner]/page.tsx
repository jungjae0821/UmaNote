import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { notFound } from "next/navigation";
import { SimulatorScreen } from "../../SimulatorScreen";
import { StepUpScreen } from "../../StepUpScreen";

// /simulator?lane=…&banner=… 주소를 next.config.ts에서 이 경로로 바꿔 보낸다.
// 주소별로 처음 요청될 때 만들어 두고 다음 0시·6시·12시·18시 갱신까지 그대로 쓴다
// 배너마다 주소가 달라도 같은 시뮬레이터 화면이므로 구글에는 /simulator 하나로 알린다
export const metadata: Metadata = pageMeta("가챠 시뮬레이터", "우마무스메 실제 픽업 배너와 제공 비율로 뽑기를 미리 돌려 봅니다.", "/simulator");
// 날짜·픽업이 바뀌는 한국시간 0시·6시·12시·18시에는 /api/revalidate가 비운다. 그 사이에는 다시 그리지 않아 캐시 읽기를 아낀다
export const revalidate = 21600;

export function generateStaticParams() {
  return [];
}

export default async function SimulatorBannerPage({ params }: { params: Promise<{ lane: string; banner: string }> }) {
  const { lane, banner } = await params;
  if (lane !== "train" && lane !== "support" && lane !== "stepup") notFound();
  if (banner !== "latest" && !/^\d+$/.test(banner)) notFound();
  if (lane === "stepup") return <StepUpScreen bannerId={banner === "latest" ? null : Number(banner)} />;
  return <SimulatorScreen lane={lane} bannerId={banner === "latest" ? null : Number(banner)} />;
}
