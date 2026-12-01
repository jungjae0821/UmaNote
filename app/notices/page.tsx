import type { Metadata } from "next";
import { getBoards, todayIso } from "@/lib/cafeNotices.server";
import { NoticesView } from "./NoticesView";

export const metadata: Metadata = { title: "공지사항" };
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
