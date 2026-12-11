import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { SyncView } from "./SyncView";
import "./sync.css";

export const metadata: Metadata = pageMeta("데이터 옮기기", "사료계산기 입력, 찜한 픽업, 뽑기 기록을 6자리 코드로 다른 기기에 옮깁니다.", "/sync");

export default function SyncPage() {
  return (
    <>
      <div className="page-head">
        <h1>데이터 옮기기</h1>
      </div>
      <SyncView />
    </>
  );
}
