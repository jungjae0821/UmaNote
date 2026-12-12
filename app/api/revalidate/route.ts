import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { DAILY_REFRESH_TAG } from "@/lib/cacheTags";
import { logFailure } from "@/lib/fetchJson";
import { getBanners } from "@/lib/gametora";
import { JP_GACHA_TAG } from "@/lib/jpGacha.server";

const WARM = ["/calculator", "/futures", "/shop"];
/** 지금부터 이 기간 안에 진행 중이거나 시작하는 픽업의 카드 상세를 미리 그린다 */
const PICKUP_AHEAD_SEC = 3 * 86_400;
const MAX_CARD_PAGES = 24;

async function warm(paths: string[], base: string) {
  const results = await Promise.allSettled(paths.map((path) => fetch(new URL(path, base), { cache: "no-store" })));
  results.forEach((r, i) => {
    if (r.status === "rejected" || !r.value.ok) logFailure(`${paths[i]} 미리 그리기`, r.status === "rejected" ? r.reason : r.value.status);
  });
}

async function pickupCardPaths(): Promise<string[]> {
  const now = Date.now() / 1000;
  const banners = await getBanners();
  const paths = banners
    .filter((b) => b.endTs >= now && b.startTs <= now + PICKUP_AHEAD_SEC)
    .flatMap((b) => b.pickups.map((p) => `/characters/${p.card.lane === "train" ? "t" : "s"}${p.card.id}`));
  return [...new Set(paths)].slice(0, MAX_CARD_PAGES);
}

// Vercel Schedules가 한국시간 0시(날짜 바뀜)·6시·12시(픽업 전환)·18시에 부른다 (vercel.json의 schedules).
// 캐시된 페이지는 만료 뒤 첫 방문자에게 예전 화면을 한 번 더 보여 주므로, 한동안 방문이 없으면
// 오늘 날짜·진행 중 픽업이 하루 넘게 밀릴 수 있다. 이때 모든 페이지를 비워 다음 방문에 새로 그리게 한다.
// 같은 시각에 일본서버 가챠 일정(gametora·umapyoi·uma.guide 무료 뽑기)도 비워서 새로 받아 한국 예상일(+476일)에 다시 옮긴다.
// 상품정보·셀렉트 스텝업도 같은 태그라 새 확정 가챠·스텝업 공지, 새 주년 선택권, 한국 일정을 함께 다시 읽는다.
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  // path로 부르는 Schedules는 CRON_SECRET을 Authorization 헤더로 붙여 보낸다. 다른 곳에서 마구 부르지 못하게 막는다
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ revalidated: false }, { status: 401 });
  }
  revalidateTag(JP_GACHA_TAG);
  revalidateTag(DAILY_REFRESH_TAG);
  revalidatePath("/", "layout");
  // 응답을 보낸 뒤 일본 가챠 일정을 쓰는 페이지를 한 번씩 불러, 새 일정을 받아 예상 배너를 미리 만들어 둔다
  after(async () => {
    await warm(WARM, request.url);
    // 카드 상세는 처음 요청될 때 그려서 첫 방문자가 1~2초 기다린다. 홈에서 바로 들어가는 진행 중·다음 픽업 카드는 미리 그려 둔다
    await warm(await pickupCardPaths(), request.url);
  });
  return Response.json({ revalidated: true, tags: [JP_GACHA_TAG, DAILY_REFRESH_TAG], at: new Date().toISOString() });
}
