/**
 * 한국시간 0시·6시·12시·18시에 /api/revalidate가 비우는 데이터 캐시 태그.
 * 이 태그를 단 캐시는 평소 6시간 동안 그대로 두어 Vercel Runtime Cache 읽기와 페이지 재생성을 줄인다.
 */
export const DAILY_REFRESH_TAG = "daily-refresh";

/** 태그를 단 캐시의 기본 주기. 스케줄이 빠져도 이 시간 안에는 새로 받는다 */
export const DAILY_REFRESH_SECONDS = 21_600;
