import type { Metadata } from "next";
import { Suspense } from "react";
import { NavProgress } from "@/components/NavProgress";
import { Sidebar } from "@/components/Sidebar";
import { Wash } from "@/components/Wash";
import { getTrainWashes } from "@/lib/gametora";
import "./fonts.css";
import "./globals.css";

// 모든 페이지가 쓰는 조각(기본 글자 + 자주 쓰는 한글 2,350자)은 CSS를 읽기 전에 미리 받기 시작한다
const PRELOAD_FONTS = [
  "/fonts/gyeonggi-title/v1/base.woff2",
  "/fonts/gyeonggi-title/v1/ko.woff2",
  "/fonts/gyeonggi-batang/v1/base.woff2",
  "/fonts/gyeonggi-batang/v1/ko.woff2",
];

export const metadata: Metadata = {
  title: { default: "우마노트", template: "%s | 우마노트" },
  description: "우마무스메 한국서버 픽업·이벤트 일정, 뽑기 시뮬레이터, 사료계산기",
  appleWebApp: { title: "우마노트" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const now = Math.floor(Date.now() / 1000);
  const washes = await getTrainWashes(now);

  return (
    <html lang="ko">
      <head>
        {PRELOAD_FONTS.map((href) => (
          <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="" />
        ))}
      </head>
      <body>
        <Suspense>
          <NavProgress />
        </Suspense>
        <Wash candidates={washes} serverNow={now} />
        <div className="app">
          <Sidebar />
          <main className="page">
            {children}
            <footer className="site-footer">
              우마노트는 비공식 사이트입니다. 게임 내 이미지·명칭 등 모든 저작권은 Cygames, Inc.에 있습니다.
            </footer>
          </main>
        </div>
      </body>
    </html>
  );
}
