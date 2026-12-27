/** 다음 카페 공지 게시판의 점검·업데이트 공지를 알아보고, 본문의 일정을 읽어 푸시 알림 문구를 만든다.
 * 알림은 무점검 업데이트·점검(업데이트)·임시 점검 세 가지 공지에만 보낸다 */

export type NoticeKind = "noMaintenance" | "maintenance" | "emergency";

/** 알림 제목. iOS는 그 아래에 "from 우마노트"를 따로 붙이고, 이 줄은 지울 수 없다 */
export const PUSH_TITLE = "우마노트에서 알려드립니다.";

/** 본문 앞에 붙이는 종류 표시. 제목만으로는 무슨 알림인지 모르니 "[점검 예정] …"으로 알린다 */
export const KIND_LABEL: Record<NoticeKind, string> = {
  noMaintenance: "무점검 업데이트 예정",
  maintenance: "점검 예정",
  emergency: "임시 점검 예정",
};

/** 제목으로 종류를 고른다. "12월 13일(일) 점검 안내", "12월 3일(목) 무점검 업데이트 안내",
 * "(추가) 12월 10일(목) 무점검 오류 수정 업데이트 안내", "11월 25일(수) 임시 점검 안내" 같은 꼴이다.
 * "점검 연장 안내"·"점검 보상 안내"처럼 점검과 안내 사이에 말이 끼면 알리지 않는다 */
export function noticeKind(title: string): NoticeKind | null {
  if (/무점검.*업데이트\s*안내/.test(title)) return "noMaintenance";
  if (/무점검/.test(title)) return null;
  if (/임시\s*점검\s*안내/.test(title)) return "emergency";
  if (/점검\s*안내/.test(title)) return "maintenance";
  return null;
}

export type At = { month: number; day: number; hour: number; minute: number };
export type Schedule = { start: At; end: At | "untilDone" | null };

/** 글 본문 HTML을 줄 단위 글자로 바꾼다 */
export function articleText(html: string): string {
  const from = html.indexOf('id="article"');
  let body = from >= 0 ? html.slice(from) : html;
  // 본문 뒤의 댓글 영역은 버린다. 댓글에 적힌 날짜를 점검 일정으로 읽지 않게
  const comments = body.search(/id="commentListBtn"|id="comment"|class="[^"]*\bcmt_list\b/);
  if (comments > 0) body = body.slice(0, comments);
  return body
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    // 조기 종료·연장 때 예전 시각은 취소선으로 남기고 새 시각을 옆에 쓴다: "12:00 ~ <s>15:00</s> 13:40"
    .replace(/<(s|strike|del)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/​/g, "");
}

const DATE = String.raw`(\d{1,2})월\s*(\d{1,2})일(?:\s*\([^)]*\))?`;
const TIME = String.raw`(\d{1,2}):(\d{2})`;
const LINE = new RegExp(String.raw`${DATE}\s*${TIME}(?:\s*~\s*(?:(완료\s*시)|(?:${DATE}\s*)?${TIME}))?`);

/** "- 12월 13일(일) 12:00 ~ 16:00", "- 11월 19일(목) 23:00 ~ 완료 시까지", "- 12월 3일(목) 12:00",
 * "- 12월 13일(일) 23:00 ~ 12월 14일(월) 02:00"을 읽는다 */
export function parseScheduleLine(line: string): Schedule | null {
  const m = line.match(LINE);
  if (!m) return null;
  const start = { month: +m[1], day: +m[2], hour: +m[3], minute: +m[4] };
  let end: Schedule["end"] = null;
  if (m[5]) end = "untilDone";
  else if (m[8] !== undefined) {
    end = { month: m[6] ? +m[6] : start.month, day: m[7] ? +m[7] : start.day, hour: +m[8], minute: +m[9] };
  }
  return { start, end };
}

/** 본문에서 "❖ 점검 일정"·"❖ 무점검 업데이트 일정" 아래 첫 일시를 찾는다. 머리글이 없으면 본문 처음 나오는 일시를 쓴다 */
export function findSchedule(text: string): Schedule | null {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const head = lines.findIndex((l) => /일정|일시/.test(l) && /^[❖■◆●▶※\[<]/.test(l));
  if (head >= 0) {
    for (const l of lines.slice(head + 1, head + 4)) {
      const s = parseScheduleLine(l);
      if (s) return s;
    }
  }
  for (const l of lines) {
    const s = parseScheduleLine(l);
    if (s) return s;
  }
  return null;
}

const hourText = (a: At) => (a.minute ? `${a.hour}시 ${a.minute}분` : `${a.hour}시`);
const dayText = (a: { month: number; day: number }) => `${a.month}월 ${a.day}일`;
const sameDay = (a: At, b: At) => a.month === b.month && a.day === b.day;

const TAIL = "자세한 내용은 공지를 확인해주세요.";

/** 제목의 "12월 13일" — 본문에서 일시를 못 읽었을 때 쓴다 */
function titleDay(title: string) {
  const m = title.match(/(\d{1,2})월\s*(\d{1,2})일/);
  return m ? { month: +m[1], day: +m[2] } : null;
}

/** 알림 본문.
 * 무점검: "12월 3일 12시에 무점검 업데이트 진행 예정입니다. 자세한 내용은 공지를 확인해주세요."
 * 점검·임시 점검: "12월 13일 12시부터 16시까지 점검 예정입니다. 자세한 내용은 공지를 확인해주세요." */
export function pushBody(kind: NoticeKind, schedule: Schedule | null, title: string): string {
  if (!schedule) {
    const d = titleDay(title);
    const when = d ? `${dayText(d)} ` : "";
    return kind === "noMaintenance" ? `${when}무점검 업데이트 진행 예정입니다. ${TAIL}` : `${when}점검 예정입니다. ${TAIL}`;
  }
  const { start, end } = schedule;
  if (kind === "noMaintenance") return `${dayText(start)} ${hourText(start)}에 무점검 업데이트 진행 예정입니다. ${TAIL}`;
  const from = `${dayText(start)} ${hourText(start)}부터`;
  if (end === "untilDone") return `${from} 완료 시까지 점검 예정입니다. ${TAIL}`;
  if (!end) return `${from} 점검 예정입니다. ${TAIL}`;
  const to = sameDay(start, end) ? hourText(end) : `${dayText(end)} ${hourText(end)}`;
  return `${from} ${to}까지 점검 예정입니다. ${TAIL}`;
}

/** 푸시로 보낼 제목과 본문. 본문은 "[점검 예정] 12월 13일 12시부터 16시까지 점검 예정입니다. …" 꼴이다 */
export function pushMessage(kind: NoticeKind, schedule: Schedule | null, title: string) {
  return { title: PUSH_TITLE, body: `[${KIND_LABEL[kind]}] ${pushBody(kind, schedule, title)}` };
}
