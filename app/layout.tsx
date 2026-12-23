import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Suspense } from "react";
import { NavProgress } from "@/components/NavProgress";
import { ScrollTop } from "@/components/ScrollTop";
import { Sidebar } from "@/components/Sidebar";
import { NAV_COLLAPSED_KEY } from "@/lib/navState";
import { Wash } from "@/components/Wash";
import { getTrainWashes } from "@/lib/gametora";
import { OG_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./fonts.css";
import "./globals.css";

// 모든 페이지가 쓰는 조각(기본 글자 + 사이트에 나오는 한글)은 CSS를 읽기 전에 미리 받기 시작한다
const PRELOAD_FONTS = [
  "/fonts/gyeonggi-title/v1/base.woff2",
  "/fonts/gyeonggi-title/v1/ko-site.woff2",
  "/fonts/gyeonggi-batang/v1/base.woff2",
  "/fonts/gyeonggi-batang/v1/ko-site.woff2",
];

const NAV_STATE_SCRIPT = `try{if(localStorage.getItem("${NAV_COLLAPSED_KEY}")==="1")document.documentElement.dataset.nav="collapsed"}catch(e){}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["우마무스메", "우마무스메 한섭", "미래시", "픽업 일정", "사료계산기", "가챠 시뮬레이터", "우마노트"],
  appleWebApp: { title: SITE_NAME },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "ko_KR",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    url: "/",
    images: [OG_IMAGE],
  },
  twitter: { card: "summary_large_image", images: [OG_IMAGE.url] },
  // 구글 서치 콘솔 소유 확인. Vercel 환경 변수 GOOGLE_SITE_VERIFICATION에 HTML 태그의 content 값을 넣는다
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const now = Math.floor(Date.now() / 1000);
  const washes = await getTrainWashes(now);

  return (
    // 사이드바 접힘 상태는 data-nav로 들고 다닌다. 첫 페인트 전에 붙여 펼쳐졌다 접히는 깜빡임을 막는다
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NAV_STATE_SCRIPT }} />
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
        <ScrollTop />
        {/* 방문 통계(쿠키 없음). 평소에는 Oracle 서버의 Umami에, 장애로 Vercel로 넘어간 동안에는 Vercel Analytics에 모인다 */}
        <script
          defer
          src="/u/script.js"
          data-website-id="12e11fe8-649a-4955-b8d9-751d17135296"
          data-domains="uma-note.xyz"
        />
        <Analytics />
      </body>
    </html>
  );
}
