import type { MetadataRoute } from "next";
import { getCards, getEvents, hasEventDetail } from "@/lib/gametora";
import { SITE_URL } from "@/lib/site";

// 카드·이벤트 목록이 바뀌는 0시·6시·12시·18시 갱신 주기에 맞춘다
export const revalidate = 21600;

const STATIC_PAGES: { path: string; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"]; priority: number }[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/futures", changeFrequency: "daily", priority: 0.9 },
  { path: "/calculator", changeFrequency: "weekly", priority: 0.9 },
  { path: "/events", changeFrequency: "daily", priority: 0.8 },
  { path: "/characters", changeFrequency: "weekly", priority: 0.8 },
  { path: "/simulator", changeFrequency: "weekly", priority: 0.7 },
  { path: "/support-compare", changeFrequency: "weekly", priority: 0.7 },
  { path: "/notices", changeFrequency: "daily", priority: 0.6 },
  { path: "/shop", changeFrequency: "weekly", priority: 0.6 },
  { path: "/birthdays", changeFrequency: "monthly", priority: 0.5 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const cards = await getCards();
  const events = await getEvents(cards);

  return [
    ...STATIC_PAGES.map((p) => ({ url: `${SITE_URL}${p.path}`, changeFrequency: p.changeFrequency, priority: p.priority })),
    ...cards.map((c) => ({
      url: `${SITE_URL}/characters/${c.lane === "train" ? "t" : "s"}${c.id}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...events
      .filter((e) => hasEventDetail(e.kind))
      .map((e) => ({ url: `${SITE_URL}/events/${e.id}`, changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}
