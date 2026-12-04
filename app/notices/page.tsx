import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { getBoards, todayIso } from "@/lib/cafeNotices.server";
import { NoticesView } from "./NoticesView";

export const metadata: Metadata = pageMeta("공지사항", "우마무스메 한국 공식 카페의 공지와 업데이트 소식을 한곳에서 봅니다.", "/notices");
// 다음 카페 공지는 30분마다 새로 받는다
export const revalidate = 1800;

export default async function NoticesPage() {
  const boards = await getBoards();
  return (
    <>
      <div className="page-head">
        <h1>공지사항</h1>
      </div>
      <NoticesView boards={boards} today={todayIso()} />
    </>
  );
}
