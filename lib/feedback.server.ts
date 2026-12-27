import "server-only";
import { redis, redisConfigured, withinRateLimit } from "./redis.server";

/** 문의 한 건의 글자 수 상한 */
export const FEEDBACK_MAX_CHARS = 2000;
/** 문의는 디스코드 알림이 본래 받는 곳이라, Redis에는 알림이 실패했을 때를 대비해 하루만 둔다 */
const TTL_SEC = 86400;

const WEBHOOK = process.env.DISCORD_FEEDBACK_WEBHOOK_URL;

export const feedbackConfigured = redisConfigured;

/** 같은 주소에서 10분에 5건까지 */
export const feedbackWithinLimit = (request: Request) => withinRateLimit(request, "feedback", 5, 600);

export type Feedback = { text: string; page: string; at: string };

/** 문의 한 건을 따로 된 키로 두어 하루 뒤 저마다 저절로 지워지게 한다 */
export async function storeFeedback(f: Feedback): Promise<void> {
  await redis("SET", `feedback:${f.at}:${crypto.randomUUID().slice(0, 8)}`, JSON.stringify(f), "EX", TTL_SEC);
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
