// 상세 페이지 영상 스냅샷에 새 영상을 덧붙인다. 이미 있는(직접 확인한) 항목은 바꾸지 않는다.
// - lib/data/krIntroVideos.json: 한국 공식 채널 「트레센 학원 학생 소개」 재생목록 RSS → gametora 캐릭터 한국어 이름으로 캐릭터 ID를 찾는다
// - lib/data/victoryShorts.json: DheeAida 쇼츠 RSS → gametora 이격 의상명으로 카드 ID를 찾는다 (lib/victoryShorts.ts)
// RSS는 최신 15개만 주므로, 런타임 RSS 보충에서 밀려나기 전에 매일 스냅샷으로 옮겨 둔다 (.github/workflows/sync-snapshots.yml).
// 실행: node scripts/sync-videos.mjs
import fs from 'node:fs/promises';
import { matchVictoryShorts } from '../lib/victoryShorts.ts';
import { DHEE_SHORTS_FEED, KR_INTRO_FEED, introName, normName, parseYoutubeFeed } from '../lib/youtubeFeed.ts';

const GAMETORA = 'https://gametora.com/data';
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; };
const manifest = await (await get(`${GAMETORA}/manifests/umamusume.json`)).json();
const gametora = async (key) => (await get(`${GAMETORA}/umamusume/${key}.${manifest[key]}.json`)).json();
const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

async function update(file, add) {
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  const added = add(data.videos);
  if (added.length === 0) return console.log(`${file}: 새 영상 없음`);
  data.checkedAt = today;
  data.videos = Object.fromEntries(Object.entries(data.videos).sort((a, b) => Number(a[0]) - Number(b[0])));
  await fs.writeFile(file, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`${file}: ${added.join(', ')} 추가`);
}

// 한국 학생 소개: 제목 속 이름을 gametora 한국어 이름과 맞춘다. 표기가 달라 못 맞춘 영상은 로그만 남긴다
const intro = parseYoutubeFeed(await (await get(KR_INTRO_FEED)).text());
const characters = await gametora('characters');
const charByName = new Map(characters.filter((c) => c.name_ko).map((c) => [normName(c.name_ko), c.char_id]));
await update('lib/data/krIntroVideos.json', (videos) => {
  const known = new Set(Object.values(videos).map((v) => v.id));
  const added = [];
  for (const v of intro) {
    const name = introName(v.title);
    if (!name || known.has(v.id)) continue;
    const charId = charByName.get(normName(name));
    if (charId === undefined) { console.warn(`한국 학생 소개: 캐릭터를 못 찾음 ${v.title}`); continue; }
    if (videos[charId]) continue;
    videos[charId] = { name, id: v.id };
    added.push(`${charId} ${name}`);
  }
  return added;
});

// 승리 포즈 쇼츠: 의상명이 애매하면 matchVictoryShorts가 건너뛴다
const shorts = parseYoutubeFeed(await (await get(DHEE_SHORTS_FEED)).text());
const cards = await gametora('character-cards');
await update('lib/data/victoryShorts.json', (videos) => {
  const known = new Set(Object.values(videos));
  const added = [];
  for (const [cardId, id] of Object.entries(matchVictoryShorts(shorts, cards))) {
    if (videos[cardId] || known.has(id)) continue;
    videos[cardId] = id;
    added.push(cardId);
  }
  // 원본 의상 쇼츠(제목이 캐릭터 이름뿐)는 쓰지 않으므로 경고하지 않는다
  const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const names = new Set(cards.map((c) => flat(c.name_en ?? '')));
  for (const s of shorts) {
    const label = s.title.replace(/\s*Victory Pose.*$/i, '');
    if (label === s.title || names.has(flat(label)) || known.has(s.id) || added.some((c) => videos[c] === s.id)) continue;
    console.warn(`승리 포즈: 의상을 못 찾음 ${s.title}`);
  }
  return added;
});
