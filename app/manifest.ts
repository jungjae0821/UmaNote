import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "우마노트",
    short_name: "우마노트",
    description: "우마무스메 한국서버 픽업·이벤트 일정, 뽑기 시뮬레이터, 사료계산기",
    lang: "ko",
    start_url: "/",
    // 홈 화면·앱으로 설치할 수 있으려면 browser가 아닌 standalone이어야 한다
    display: "standalone",
    background_color: "#0f2f4a",
    theme_color: "#0f2f4a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
