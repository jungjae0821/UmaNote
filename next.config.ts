import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // lint는 npm run lint로 따로 돌린다. 빌드(배포)가 lint 결과로 멈추지 않게 한다
  eslint: { ignoreDuringBuilds: true },
  // 바깥 사이트 그림을 화면 크기에 맞게 줄여 준다 (lib/img.ts의 fit).
  // 예비 서버인 Vercel에서는 변환 횟수가 요금에 잡히니 원본 주소를 그대로 쓴다
  images: {
    unoptimized: !!process.env.VERCEL,
    remotePatterns: [
      { protocol: "https", hostname: "gametora.com", pathname: "/images/umamusume/**" },
      { protocol: "https", hostname: "media.gametora.com", pathname: "/umamusume/**" },
      { protocol: "https", hostname: "prd-info-umamusume.akamaized.net", pathname: "/announce/**" },
      { protocol: "https", hostname: "*.ytimg.com", pathname: "/vi/**" },
    ],
    // 원본 그림은 주소가 같으면 거의 바뀌지 않는다. 한 번 줄인 그림은 30일 동안 다시 만들지 않는다
    minimumCacheTTL: 2_592_000,
    // 75는 next/image 기본값, 90은 일러스트용(lib/img.ts의 QUALITY)
    qualities: [75, 90],
  },
  // public 파일은 기본으로 매번 다시 확인한다. 폰트 조각은 주소에 버전(v1)이 붙어 내용이 바뀌지 않으니 1년 동안 그대로 쓰게 한다
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // 배경음악·효과음·메뉴 그림은 주소에 버전이 없지만 거의 바뀌지 않는다. 7일은 다시 묻지 않고, 그 뒤 30일은 쓰면서 뒤에서 확인한다
      ...["/bgm/:path*", "/sfx/:path*", "/nav/:path*"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
      })),
    ];
  },
  // 가챠 시뮬레이터는 주소의 ?lane=·?banner=에 따라 화면이 달라진다.
  // 서버가 쿼리를 읽으면 매번 새로 그려야 해서, 경로로 바꿔 보내 주소별로 캐시되게 한다
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/simulator",
          has: [
            { type: "query", key: "lane", value: "(?<lane>train|support|stepup)" },
            { type: "query", key: "banner", value: "(?<banner>[0-9]+)" },
          ],
          destination: "/simulator/:lane/:banner",
        },
        {
          source: "/simulator",
          has: [{ type: "query", key: "lane", value: "(?<lane>train|support|stepup)" }],
          destination: "/simulator/:lane/latest",
        },
        {
          source: "/simulator",
          has: [{ type: "query", key: "banner", value: "(?<banner>[0-9]+)" }],
          destination: "/simulator/train/:banner",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
