// 육성 카드 상세의 영상 고르기 (정식 상세와 준비 중 상세가 같이 쓴다)
import { getIntroVideo } from "@/lib/umapyoi";
import { getKrIntroVideo, getVictoryShort } from "@/lib/youtube";

/** 육성 카드 ID는 캐릭터 ID × 100 + 의상 순번. 순번 01이 원본 의상, 02부터 이격 */
function isOriginalOutfit(cardId: number): boolean {
  return cardId % 100 === 1;
}

/** 캐릭터 소개 영상. 한국 공식 채널에 같은 영상이 있으면 그것, 없으면 umapyoi의 일본 영상 */
export async function introVideo(charId: number, name: string): Promise<string | null> {
  return (await getKrIntroVideo(charId, name)) ?? getIntroVideo(charId);
}

export type CardVideo = { id: string; vertical: boolean };

/** 육성 카드 상세의 영상. 원본 의상은 캐릭터 소개 영상(가로), 이격은 승리 포즈 쇼츠(세로) */
export async function cardVideo(cardId: number, charId: number, name: string): Promise<CardVideo | null> {
  if (isOriginalOutfit(cardId)) {
    const id = await introVideo(charId, name);
    return id ? { id, vertical: false } : null;
  }
  const id = await getVictoryShort(cardId);
  return id ? { id, vertical: true } : null;
}
