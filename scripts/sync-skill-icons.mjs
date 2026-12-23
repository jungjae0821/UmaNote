// gametora에 없어 public/images/skills에 직접 둔 스킬 아이콘이 gametora에 올라왔는지 보고, 올라온 번호는 목록에서 뺀다.
// 목록(lib/data/localSkillIcons.json)에서 빠지면 skillArt가 gametora 그림을 쓴다. 서버 갱신에서 sync:videos 뒤에 돈다.
// 실행: node scripts/sync-skill-icons.mjs
import fs from 'node:fs/promises';
import { gametoraSkillArt } from '../lib/art.ts';

const FILE = 'lib/data/localSkillIcons.json';
const data = JSON.parse(await fs.readFile(FILE, 'utf8'));

/** 그림이 확실히 온 때만 true. 404·접속 장애면 직접 둔 그림을 계속 쓴다 */
async function uploaded(id) {
  try {
    const r = await fetch(gametoraSkillArt(id), { signal: AbortSignal.timeout(30_000) });
    await r.body?.cancel();
    return r.ok && (r.headers.get('content-type') ?? '').startsWith('image/');
  } catch (e) {
    console.warn(`스킬 아이콘 ${id}: 확인 못 함 ${e.message}`);
    return false;
  }
}

const found = [];
for (const id of data.icons) if (await uploaded(id)) found.push(id);
if (found.length === 0) console.log(`${FILE}: gametora에 새로 올라온 아이콘 없음`);
else {
  data.icons = data.icons.filter((id) => !found.includes(id));
  await fs.writeFile(FILE, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`${FILE}: ${found.join(', ')} gametora 그림으로 전환`);
}
