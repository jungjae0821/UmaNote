/**
 * 배경음악과 반복 구간 (초). 처음엔 0초부터 틀고, loopEnd에 닿으면 loopStart로 돌아가 끊김 없이 잇는다.
 * 원곡 끝부분이 앞부분을 다시 연주하다 잘려 있어, 두 지점의 파형이 맞는 곳을 찾아 정했다.
 * 파일은 loopEnd 직전 0.1초를 loopStart 쪽 소리로 크로스페이드하고 loopEnd 뒤 0.3초만 남겨 잘라 둔 것이다
 */
export type BgmTrack = { src: string; loopStart: number; loopEnd: number };

export const BGM = {
  gachaMain: { src: "/bgm/gacha-main.mp3", loopStart: 3.33106, loopEnd: 94.91 },
  gachaTrain: { src: "/bgm/gacha-train.mp3", loopStart: 12.17863, loopEnd: 104.19 },
  gachaSupport: { src: "/bgm/gacha-support.mp3", loopStart: 3.85383, loopEnd: 95.41 },
} satisfies Record<string, BgmTrack>;
