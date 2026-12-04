/**
 * 사이트 대표 주소. sitemap·robots·공유 미리보기(OG)의 절대 주소를 만들 때 쓴다.
 * NEXT_PUBLIC_SITE_URL을 넣으면 그것, 없으면 Vercel이 넣어 주는 프로덕션 도메인, 로컬에서는 개발 서버 주소
 */
function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:5640";
}

export const SITE_URL = resolveSiteUrl();
export const SITE_NAME = "우마노트";
/** 공유 미리보기 이미지 (1200×630). 원본은 scripts/og-image.html */
export const OG_IMAGE = { url: "/og-image.png", width: 1200, height: 630, alt: SITE_NAME };
export const SITE_DESCRIPTION = "우마무스메 한국서버 픽업·이벤트 일정, 뽑기 시뮬레이터, 사료계산기";

/**
 * 페이지 메타데이터. 자식 페이지의 openGraph는 layout 것을 통째로 덮어쓰므로 공유 미리보기 제목·설명·주소를 여기서 함께 채운다.
 * path는 "/futures"처럼 사이트 안 경로. 구글이 같은 화면을 여러 주소로 보지 않도록 canonical도 같이 넣는다
 */
export function pageMeta(title: string, description: string, path: string) {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website" as const,
      siteName: SITE_NAME,
      locale: "ko_KR",
      title: `${title} | ${SITE_NAME}`,
      description,
      url: path,
      images: [OG_IMAGE],
    },
  };
}
