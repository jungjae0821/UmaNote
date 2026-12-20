// GameWith 챔피언스 미팅 공략 글이 올라오면 추천 우마무스메를 회차 ID에 붙인다 (lib/data/cmPicks.json).
// 끝나지 않은 회차는 글이 고쳐질 수 있어 매번 다시 읽고, 끝난 회차는 비어 있을 때만 채운다.
// 실행: node scripts/sync-cm-picks.mjs
import fs from "node:fs/promises";
import { cardOfArticle, cmArticleIds, isArticleFor, parseCmArticle } from "../lib/gamewith.ts";

const FILE = new URL("../lib/data/cmPicks.json", import.meta.url);
const INDEX = 272329; // チャンミ攻略｜報酬と開催履歴一覧
const GAMETORA = "https://gametora.com/data";
/** 끝난 회차는 이 기간까지만 글을 찾는다 */
const LOOK_BACK_SEC = 120 * 86_400;

const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};
const data = JSON.parse(await fs.readFile(FILE, "utf8"));
// 글을 연달아 몰아 부르지 않게 하나씩 쉬면서 읽는다
const article = async (id) => {
  await new Promise((r) => setTimeout(r, 1000));
  return (await get(`${data.source}${id}`)).text();
};

const manifest = await (await get(`${GAMETORA}/manifests/umamusume.json`)).json();
const gametora = async (key) => (await get(`${GAMETORA}/umamusume/${key}.${manifest[key]}.json`)).json();

const now = Date.now() / 1000;
const targets = (await gametora("events/champions-meeting")).filter((e) => e.end > now || (!data.picks[e.id] && e.end > now - LOOK_BACK_SEC));
if (!targets.length) {
  console.log("추천을 찾을 회차 없음");
  process.exit(0);
}

const cards = await gametora("character-cards");
const targetIds = new Set(targets.map((e) => String(e.id)));
const used = new Set(Object.entries(data.picks).filter(([id]) => !targetIds.has(id)).map(([, p]) => p.article));
const ids = cmArticleIds(await article(INDEX));
if (!ids.length) throw new Error("GameWith 챔미 모음 글에서 공략 글을 찾지 못함");
const guides = [];
for (const id of ids.filter((id) => !used.has(id))) {
  const guide = parseCmArticle(await article(id));
  if (guide) guides.push({ id, ...guide });
  else console.warn(`추천을 읽지 못한 글 ${id}`);
}

const cardIds = new Map();
let changed = false;
for (const cm of targets) {
  const found = guides.filter((g) => isArticleFor(cm, g));
  if (found.length !== 1) {
    console.log(`cm-${cm.id}: ${found.length ? `맞는 글이 여럿이라 건너뜀 (${found.map((g) => g.id).join(", ")})` : "아직 공략 글 없음"}`);
    continue;
  }
  const [guide] = found;
  const picks = [];
  const missing = [...guide.unread];
  for (const p of guide.picks) {
    if (!cardIds.has(p.article)) cardIds.set(p.article, cardOfArticle(await article(p.article), cards));
    const card = cardIds.get(p.article);
    if (card === null) missing.push(p.name);
    else if (!picks.some((x) => x.card === card)) picks.push({ card, style: p.style });
  }
  if (missing.length) console.warn(`cm-${cm.id}: 카드를 못 찾음 ${missing.join(", ")}`);
  // 카드를 다 찾지 못했으면 이미 있는 목록을 줄이지 않는다
  if (!picks.length || (missing.length && data.picks[cm.id])) continue;
  const entry = { article: guide.id, picks };
  if (JSON.stringify(entry) === JSON.stringify(data.picks[cm.id])) continue;
  data.picks[cm.id] = entry;
  changed = true;
  console.log(`cm-${cm.id}: 글 ${guide.id}의 추천 ${picks.length}명`);
}
if (changed) await fs.writeFile(FILE, `${JSON.stringify(data, null, 1)}\n`);
else console.log("바뀐 추천 없음");
