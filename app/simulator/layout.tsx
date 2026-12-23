import { Bgm } from "@/components/Bgm";
import { BGM } from "@/lib/bgmTracks";

// 배너를 바꿔도 layout은 그대로 남아서 음악이 끊기지 않는다. 결과 화면 곡은 보고 있는 종류의 것만 useRevealBgmWarm이 받는다
export default function SimulatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Bgm track={BGM.gachaMain} />
      {children}
    </>
  );
}
