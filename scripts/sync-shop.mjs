// 상품정보(선택권·랜덤 확정 뽑기권)와 셀렉트 스텝업 가챠 스냅샷을 lib/data/shop.json으로 만든다.
// 만드는 규칙은 lib/shopBuild.ts에 있고, 0시·12시 자동 갱신(lib/shop.server.ts)도 같은 규칙으로 새 공지만 덧붙인다.
// 출처
// - 보상 시트 `패키지(선택권,흑우팩)` 탭: 유료 선택권 패키지의 날짜와 가격, 흑우팩(회수 한정 쥬얼팩)의 날짜·쥬얼 수·구매 횟수
// - lib/data/rewards.json: 기념 미션의 무료 SSR 선택권, 운영 선물·교환소의 무료 SSR·★3 확정권 (화면에는 넣지 않음)
// - umapyoi.net 가챠 목록(type 5 = ★3/SSR 확정 가챠, type 14 = 셀렉트 스텝업)과 그 가챠의 일본 공식 공지(개별 공지만 읽음)
// - umapyoi.net 최신 공지 64건: 새 주년 선택권의 범위·판매 기간
// - umapyoi.net 공지 목록(시트의 첫 흑우팩 판매까지 거슬러): 흑우팩 판매 기간, 시트에 아직 없는 흑우팩
// - gametora: 한국서버 특수 가챠 일정(확정 가챠의 실제 한국 날짜), 카드 이름표
import fs from 'node:fs/promises';
import { fetchOk, writeAtomic } from './io.mjs';
import {
  BASE_SELECT_SCOPE, PACKAGE_GID, SHEET, buildGachaItems, cardTables, freeTickets, gachaGroups, jewelPacksFromCsv, mergeJewelPacks, unionPacks, paidSelectFromCsv, parseJewelPackPeriods, parseSelectNotices, plain,
} from '../lib/shopBuild.ts';

const UMAPYOI = 'https://umapyoi.net/api/v1';
const GAMETORA = 'https://gametora.com/data';
const get = async (url, type = 'json') => {
  const r = await fetchOk(url);
  return type === 'json' ? r.json() : r.text();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toNotice = (n) => ({ id: n.announce_id, title: n.title ?? '', text: plain(n.message ?? ''), postAt: n.post_at });

const manifest = await get(`${GAMETORA}/manifests/umamusume.json`);
const gt = (k) => get(`${GAMETORA}/umamusume/${k}.${manifest[k]}.json`);
const [charCards, supportCards, krSpecial, list, csv, latest] = await Promise.all([
  gt('character-cards'),
  gt('support-cards'),
  gt('ko/gacha/special'),
  get(`${UMAPYOI}/gacha`),
  get(`${SHEET}/gviz/tq?tqx=out:csv&gid=${PACKAGE_GID}`, 'text'),
  Promise.all([get(`${UMAPYOI}/news/latest/32/0`), get(`${UMAPYOI}/news/latest/32/32`)]).then((p) => p.flat()),
]);
const tables = cardTables(charCards, supportCards);
const defs = { ...BASE_SELECT_SCOPE, ...parseSelectNotices(latest.map(toNotice)) };

// 확정 가챠·스텝업 공지는 하나씩만 읽는다
const groups = gachaGroups(list);
const notices = new Map();
for (const id of new Set(groups.map((g) => g.announce))) {
  try {
    notices.set(id, toNotice(await get(`${UMAPYOI}/news/${id}`)));
  } catch (e) {
    console.warn('공지 못 읽음', id, e.message);
  }
  await sleep(120);
}
const gacha = buildGachaItems(groups, notices, new Map(krSpecial.map((b) => [b.id, b])), tables, console.warn);
const { rows } = JSON.parse(await fs.readFile('lib/data/rewards.json', 'utf8'));

// 흑우팩 판매 기간: 시트의 첫 판매 2주 전까지 공지 목록을 거슬러 「N回限定 ジュエル」 공지만 모은다
const packSales = jewelPacksFromCsv(csv);
const oldest = Math.min(...packSales.map((s) => s.startJp)) * 86_400 - 14 * 86_400;
const packNotices = [];
for (let off = 0; off < 4000; off += 32) {
  const page = await get(`${UMAPYOI}/news/latest/32/${off}`);
  if (!page.length) break;
  for (const n of page) if (/回限定\s*ジュエル/.test(n.message ?? '')) packNotices.push(toNotice(n));
  if (page.at(-1).post_at < oldest) break;
  await sleep(120);
}
const previous = JSON.parse(await fs.readFile('lib/data/shop.json', 'utf8')).jewelPacks ?? [];
// 시트에 없는 판매는 공지로 만들고, 이전 스냅샷에만 있는 공지 판매(오래되어 목록에서 밀려난 것)도 남긴다
const jewelPacks = unionPacks(mergeJewelPacks(packSales, parseJewelPackPeriods(packNotices), new Map(previous.map((p) => [p.id, p.endKr]))), previous);

const items = [...paidSelectFromCsv(csv, defs, tables), ...freeTickets(rows, defs, tables), ...gacha.confirmed].sort((a, b) => a.startKr - b.startKr || a.id.localeCompare(b.id));
const stepUps = gacha.stepUps.sort((a, b) => a.startJp - b.startJp || a.lane.localeCompare(b.lane));
const output = {
  checkedAt: new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10),
  sources: { sheet: `${SHEET}/edit#gid=${PACKAGE_GID}`, umapyoi: `${UMAPYOI}/gacha`, gametora: 'https://gametora.com/ko/umamusume' },
  items,
  stepUps,
  jewelPacks,
};
await writeAtomic('lib/data/shop.json', `${JSON.stringify(output, null, 1)}\n`);
const tally = {};
for (const i of items) tally[`${i.lane}/${i.kind}/${i.paid ? 'paid' : 'free'}`] = (tally[`${i.lane}/${i.kind}/${i.paid ? 'paid' : 'free'}`] ?? 0) + 1;
console.log(JSON.stringify({ items: items.length, tally, stepUps: stepUps.length, jewelPacks: output.jewelPacks.length }, null, 1));
