import { SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * 구글 검색용 구조화 데이터(schema.org JSON-LD). 화면에는 아무것도 그리지 않는다.
 * 데이터 안의 "<"는 <로 바꿔 </script>로 태그가 끊기지 않게 한다
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

/** 홈: 검색 결과에 사이트 이름을 "우마노트"로 보여 주도록 알린다 */
export function WebSiteJsonLd() {
  return (
    <JsonLd
      data={{
        "@type": "WebSite",
        name: SITE_NAME,
        alternateName: ["UmaNote", "우마 노트"],
        url: `${SITE_URL}/`,
        inLanguage: "ko-KR",
      }}
    />
  );
}

/** 상세 페이지: 검색 결과 주소 자리에 "우마노트 › 도감 › 스페셜 위크"처럼 보이게 하는 이동 경로 */
export function BreadcrumbJsonLd({ items }: { items: { name: string; path: string }[] }) {
  return (
    <JsonLd
      data={{
        "@type": "BreadcrumbList",
        itemListElement: [{ name: SITE_NAME, path: "/" }, ...items].map((it, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: it.name,
          item: `${SITE_URL}${it.path}`,
        })),
      }}
    />
  );
}
