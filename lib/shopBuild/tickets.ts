// 무료 선택권·확정권
import type { ShopItem } from "../shop.ts";
import type { Lane } from "../gametora.ts";
import { type CardTables, GAP, z2h } from "./common.ts";
import { selectScope, type SelectScopeDef } from "./select.ts";

// ---------- 무료 선택권·확정권 (기존 보상 자료, 화면에는 넣지 않고 스냅샷에만 남긴다) ----------
function eventKo(name: string) {
  return z2h(name)
    .replace(/\n/g, " ")
    .replace(/(\d+)万ダウンロード突破!.*$/, "$1만 다운로드 돌파 기념 선물")
    .replace(/「The Game Awards 2025」Best Mobile Game受賞記念プレゼント!/, "The Game Awards 2025 수상 기념 선물")
    .replace(/^이벤트 교환소 #\d+ · .*$/, "이벤트 교환소")
    .replace(/Half Anniversary/, "하프 애니버서리")
    .replace(/(\d(?:\.\d)?)(?:st|nd|rd|th) Anniversary/, "$1주년")
    .replace(/記念ミッション/, " 기념 미션 ")
    .replace(/第(\d+)弾/, "제$1탄")
    .replace(/\s+/g, " ")
    .trim();
}
function ticketKo(key: string): { lane: Lane; kind: "select" | "random"; name: string } | null {
  const k = z2h(key);
  let m = k.match(/^(.+?) SSR引換券$/);
  if (m) return { lane: "support", kind: "select", name: `${eventKo(m[1])} SSR 선택권` };
  m = k.match(/^SSRメイクデビューガチャ第(\d+)R$/);
  if (m) return { lane: "support", kind: "random", name: `SSR 확정 메이크 데뷔 가챠 제${m[1]}R 티켓` };
  m = k.match(/^★3メイクデビューガチャ第(\d+)R$/);
  if (m) return { lane: "train", kind: "random", name: `★3 확정 메이크 데뷔 가챠 제${m[1]}R 티켓` };
  return null;
}
type RewardRow = { id: string; name: string; startJp: number; endJp?: number | null; reference: string; specialTickets?: Record<string, number> };

export function freeTickets(rows: RewardRow[], defs: Record<string, SelectScopeDef>, t: CardTables | null): ShopItem[] {
  const items: ShopItem[] = [];
  for (const r of rows) {
    for (const [key, n] of Object.entries(r.specialTickets ?? {})) {
      const tk = ticketKo(key);
      if (!tk) continue;
      const anniv = tk.kind === "select" ? tk.name.match(/^(\d(?:\.\d)?주년)/)?.[1] : null;
      const sc = anniv ? selectScope(defs, t, anniv, tk.lane) : null;
      // 한 행에 같은 종류의 교환권이 둘 있으면 뒤의 것에 번호를 붙여 ID가 겹치지 않게 한다(하나뿐이면 예전 ID 그대로)
      const baseId = `free-${r.id}-${tk.lane}-${tk.kind}`;
      let id = baseId;
      for (let k = 2; items.some((it) => it.id === id); k++) id = `${baseId}-${k}`;
      items.push({
        id,
        ...tk,
        paid: false,
        how: eventKo(r.name),
        startJp: r.startJp,
        endJp: r.endJp ?? null,
        startKr: r.startJp + GAP,
        endKr: r.endJp != null ? r.endJp + GAP : null,
        krConfirmed: false,
        count: n,
        scope: sc?.scope ?? null,
        rules: sc?.rules ?? null,
        url: sc?.url ?? r.reference,
        sourceLabel: sc?.url || r.reference.includes("umamusume.jp") ? "일본 공식 공지" : r.reference.includes("uma.guide") ? "uma.guide" : "GameTora",
      });
    }
  }
  return items;
}

