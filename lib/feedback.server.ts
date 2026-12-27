import "server-only";
import { redis, redisConfigured, withinRateLimit } from "./redis.server";

/** 문의 한 건의 글자 수 상한 */
export const FEEDBACK_MAX_CHARS = 2000;
/** Redis에 남겨 두는 최근 문의 수 */
const KEEP = 1000;
const LIST_KEY = "feedback";

const WEBHOOK = process.env.DISCORD_FEEDBACK_WEBHOOK_URL;

export const feedbackConfigured = redisConfigured;

/** 같은 주소에서 10분에 5건까지 */
export const feedbackWithinLimit = (request: Request) => withinRateLimit(request, "feedback", 5, 600);

export type Feedback = { text: string; page: string; at: string };

/** 문의를 Redis 목록 맨 앞에 넣고 오래된 것은 잘라 낸다 */
export async function storeFeedback(f: Feedback): Promise<void> {
  await redis("LPUSH", LIST_KEY, JSON.stringify(f));
  await redis("LTRIM", LIST_KEY, 0, KEEP - 1);
}

/** 디스코드 채널로 알린다. 웹훅이 없거나 실패해도 문의 접수는 막지 않는다 */
export async function notifyDiscord(f: Feedback): Promise<void> {
  if (!WEBHOOK) return;
  const res = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "슈엔",
      // 본문에 @everyone 같은 글이 있어도 아무도 부르지 않게 한다
      allowed_mentions: { parse: [] },
      embeds: [{ description: f.text, footer: { text: f.page }, timestamp: f.at }],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Discord ${res.status}`);
}
