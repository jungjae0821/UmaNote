import type { HeroSlide } from "@/components/HeroCarousel";
import { dayFromTimestamp } from "@/lib/dates";

/**
 * 직접 넣는 콜라보·오프라인 행사 히어로 배너 (공식카페 공지 기준, 한국 시간).
 * 끝나기 전까지 홈 히어로 맨 앞에 둔다.
 */
const COLLAB_SLIDES: HeroSlide[] = [
  {
    id: "collab-gs25-2026",
    kindName: "콜라보",
    name: "우마무스메 프리티 더비 × GS25 콜라보",
    start: dayFromTimestamp(Date.UTC(2026, 11, 30) / 1000),
    end: dayFromTimestamp(Date.UTC(2027, 1, 9) / 1000),
    // 2026-12-30 00:00 ~ 2027-02-09 23:59:59 (UTC+9)
    startTs: Date.UTC(2026, 11, 29, 15) / 1000,
    endTs: Date.UTC(2027, 1, 9, 15) / 1000 - 1,
    art: "/images/events/gs25-collab-2026.webp",
    whole: true,
    background: "linear-gradient(120deg, #5b6fd6 0%, #c46ad8 55%, #e88fc2 100%)",
    story: false,
    pinned: true,
  },
  {
    id: "live-the-stage-seoul-2027",
    kindName: "라이브",
    name: "7th EVENT THE STAGE 서울 공연",
    start: dayFromTimestamp(Date.UTC(2027, 2, 13) / 1000),
    end: dayFromTimestamp(Date.UTC(2027, 2, 14) / 1000),
    // 2027-03-13(토) ~ 03-14(일), 고려대학교 화정체육관 (UTC+9)
    startTs: Date.UTC(2027, 2, 12, 15) / 1000,
    endTs: Date.UTC(2027, 2, 14, 15) / 1000 - 1,
    art: "/images/events/the-stage-seoul-2027.webp",
    whole: true,
    background: "linear-gradient(120deg, #2a1712 0%, #7a1e1a 55%, #3b2418 100%)",
    story: false,
    pinned: true,
  },
];

export function getCollabSlides(now: number): HeroSlide[] {
  return COLLAB_SLIDES.filter((s) => s.endTs >= now);
}
