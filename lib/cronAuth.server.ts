import "server-only";
import { timingSafeEqual } from "node:crypto";

/** 예약 작업이 붙여 보내는 Authorization: Bearer CRON_SECRET 확인. 글자를 하나씩 비교하는 시간 차로 비밀값을 알아내지 못하게 한다 */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}
