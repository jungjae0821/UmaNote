// umapyoi.net 캐릭터 프로필. gametora에 없는 학년과 소개 영상만 가져온다.
import "server-only";
import { fetchJson, isNotFound, logFailure } from "./fetchJson";

const GRADE_KO: Record<string, string> = {
  "Middle School": "중등부",
  "High School": "고등부",
  "???": "???",
};

/** 학년이 없거나(트레센 학생이 아닌 캐릭터) 불러오지 못하면 null */
export async function getGrade(charId: number): Promise<string | null> {
  try {
    const d = await fetchJson<{ grade: string | null }>(`https://umapyoi.net/api/v1/character/${charId}`, 86400);
    return d.grade ? (GRADE_KO[d.grade] ?? null) : null;
  } catch (err) {
    if (isNotFound(err)) return null; // 프로필이 없는 캐릭터(예: 9002)는 오류가 아니다
    logFailure("umapyoi 프로필", err);
    return null;
  }
}

/** 캐릭터 소개 영상의 YouTube ID. 영상이 없거나 불러오지 못하면 null */
export async function getIntroVideo(charId: number): Promise<string | null> {
  try {
    const list = await fetchJson<{ label: string; value: string }[]>(`https://umapyoi.net/api/v1/character/movies/${charId}`, 86400);
    const id = Array.isArray(list) ? list.find((m) => m.label === "intro_youtube_id")?.value : undefined;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch (err) {
    if (isNotFound(err)) return null;
    logFailure("umapyoi 소개 영상", err);
    return null;
  }
}
