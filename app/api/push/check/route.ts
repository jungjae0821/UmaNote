import { BOARDS, CAFE, boardPosts, parseBoard, postUrl } from "@/lib/cafeNotices";
import { todayIso } from "@/lib/cafeNotices.server";
import { KIND_TITLE, articleText, findSchedule, noticeKind, pushBody } from "@/lib/maintenancePush";
import { getLastNoticeId, pushConfigured, sendToAll, setLastNoticeId } from "@/lib/push.server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FLDID = BOARDS.notice.fldid;

async function cafeHtml(url: string) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.text();
}

// GitHub Actions(.github/workflows/notice-push.yml)가 30분마다 부른다.
// 공지 게시판에 지난번보다 큰 번호의 글이 생겼고 그 글이 무점검 업데이트·점검·임시 점검 공지면, 본문의 일정을 읽어 구독자에게 알린다.
// 처음 부를 때는 지금 최신 글 번호만 적어 두고 아무것도 보내지 않는다(예전 공지를 한꺼번에 보내지 않게)
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }
  if (!pushConfigured()) return Response.json({ ok: false, error: "푸시 환경변수가 없음" }, { status: 503 });

  const posts = boardPosts(parseBoard(await cafeHtml(`https://m.cafe.daum.net/${CAFE}/${FLDID}`), todayIso()), FLDID);
  if (posts.length === 0) return Response.json({ ok: false, error: "공지 목록을 읽지 못함" }, { status: 502 });
  const latest = Math.max(...posts.map((p) => p.dataid));

  const last = await getLastNoticeId();
  if (last === null) {
    await setLastNoticeId(latest);
    return Response.json({ ok: true, initialized: latest });
  }

  const fresh = posts.filter((p) => p.dataid > last).sort((a, b) => a.dataid - b.dataid);
  const results = [];
  for (const post of fresh) {
    const kind = noticeKind(post.title);
    if (kind) {
      // 본문을 못 읽으면 다음 번에 다시 시도하도록 기록을 이 글 앞에서 멈춘다
      const html = await cafeHtml(postUrl(FLDID, post.dataid));
      const body = pushBody(kind, findSchedule(articleText(html)), post.title);
      // 보내기 전에 먼저 적어 둔다. 보내다 죽어도 같은 알림이 두 번 가지 않게
      await setLastNoticeId(post.dataid);
      const sent = await sendToAll({ title: KIND_TITLE[kind], body, url: post.url, tag: `notice-${post.dataid}` });
      results.push({ dataid: post.dataid, title: post.title, body, ...sent });
    }
  }
  if (latest > last) await setLastNoticeId(latest);

  return Response.json({ ok: true, last: Math.max(last, latest), notified: results });
}
