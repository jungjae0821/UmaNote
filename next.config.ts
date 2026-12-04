import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // public 파일은 기본으로 매번 다시 확인한다. 폰트 조각은 주소에 버전(v1)이 붙어 내용이 바뀌지 않으니 1년 동안 그대로 쓰게 한다
  async headers() {
    return [
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  // 뽑기 시뮬레이터는 주소의 ?lane=·?banner=에 따라 화면이 달라진다.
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
