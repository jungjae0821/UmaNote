import { revalidatePath, revalidateTag } from "next/cache";
import { BOARDS, CAFE, boardPosts, parseBoard, postUrl } from "@/lib/cafeNotices";
import { todayIso } from "@/lib/cafeNotices.server";
import { cronAuthorized } from "@/lib/cronAuth.server";
import { fetchTextNoStore as cafeHtml } from "@/lib/fetchJson";
import { JP_GACHA_TAG } from "@/lib/jpGacha.server";
import { isSchedulePost } from "@/lib/krSchedule";
import { articleText, findSchedule, noticeKind, pushMessage } from "@/lib/maintenancePush";
import { getLastNoticeId, getPendingPush, pushConfigured, sendToAll, setLastNoticeId, setPendingPush } from "@/lib/push.server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FLDID = BOARDS.notice.fldid;

// 오라클 서버의 systemd 타이머(uma-note-push.timer)가 10분마다 부른다.
// 공지 게시판에 지난번보다 큰 번호의 글이 생겼고 그 글이 무점검 업데이트·점검·임시 점검 공지면, 본문의 일정을 읽어 구독자에게 알린다.
// 처음 부를 때는 지금 최신 글 번호만 적어 두고 아무것도 보내지 않는다(예전 공지를 한꺼번에 보내지 않게)
export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  if (!pushConfigured()) return Response.json({ ok: false, error: "푸시 환경변수가 없음" }, { status: 503 });

  // maxDuration(60초) 안에 끝내지 못하고 남긴 발송이 있으면 먼저 이어서 보낸다
  const deadlineMs = Date.now() + 45_000;
  const results = [];
  const pending = await getPendingPush();
  if (pending) {
    const sent = await sendToAll(pending.payload, { startIndex: pending.nextIndex, deadlineMs });
    results.push({ dataid: pending.dataid, title: pending.title, body: pending.payload.body, resumed: true, ...sent });
    if (sent.nextIndex < sent.total) {
      await setPendingPush({ ...pending, nextIndex: sent.nextIndex });
      return Response.json({ ok: true, pending: true, notified: results });
    }
    await setPendingPush(null);
  }

  const posts = boardPosts(parseBoard(await cafeHtml(`https://m.cafe.daum.net/${CAFE}/${FLDID}`), todayIso()), FLDID);
  if (posts.length === 0) return Response.json({ ok: false, error: "공지 목록을 읽지 못함" }, { status: 502 });
  const latest = Math.max(...posts.map((p) => p.dataid));

  const last = await getLastNoticeId();
  if (last === null) {
    await setLastNoticeId(latest);
    return Response.json({ ok: true, initialized: latest });
  }

  const fresh = posts.filter((p) => p.dataid > last).sort((a, b) => a.dataid - b.dataid);
  // 다음 달 스케줄 공지가 올라오면 6시간 갱신을 기다리지 않고 픽업 일정을 바로 다시 맞춘다
  if (fresh.some((p) => isSchedulePost(p.title))) {
    revalidateTag(JP_GACHA_TAG);
    revalidatePath("/", "layout");
  }
  for (const post of fresh) {
    const kind = noticeKind(post.title);
    if (kind) {
      // 본문을 못 읽으면 다음 번에 다시 시도하도록 기록을 이 글 앞에서 멈춘다
      const html = await cafeHtml(postUrl(FLDID, post.dataid));
      const { title, body } = pushMessage(kind, findSchedule(articleText(html)), post.title);
      const payload = { title, body, url: post.url, tag: `notice-${post.dataid}` };
      // 보내기 전에 먼저 적어 둔다. 보내다 죽어도 같은 알림이 두 번 가지 않게
      await setLastNoticeId(post.dataid);
      const sent = await sendToAll(payload, { deadlineMs });
      results.push({ dataid: post.dataid, title: post.title, body, ...sent });
      if (sent.nextIndex < sent.total) {
        await setPendingPush({ dataid: post.dataid, title: post.title, payload, nextIndex: sent.nextIndex });
        return Response.json({ ok: true, last: post.dataid, pending: true, notified: results });
      }
    }
  }
  if (latest > last) await setLastNoticeId(latest);

  return Response.json({ ok: true, last: Math.max(last, latest), notified: results });
}
