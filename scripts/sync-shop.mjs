// 상품정보(선택권·랜덤 확정 뽑기권)와 셀렉트 스텝업 가챠 스냅샷을 lib/data/shop.json으로 만든다.
// 출처
// - 보상 시트 `패키지(선택권,흑우팩)` 탭: 유료 선택권 패키지의 일본·한국 날짜와 가격
// - lib/data/rewards.json: 기념 미션의 무료 SSR 선택권(引換券), 운영 선물·교환소의 무료 SSR·★3 확정권
// - umapyoi.net 가챠 목록(type 5 = ★3/SSR 확정 가챠, type 14 = 셀렉트 스텝업)과 그 가챠의 일본 공식 공지(개별 공지만 읽음)
// - gametora: 한국서버 특수 가챠 일정(확정 가챠의 실제 한국 날짜), 카드 이름표(스텝업 제외 카드 ID)
import fs from 'node:fs/promises';

const GAP = 476;
const KR_LAUNCH = Math.floor(Date.UTC(2022, 5, 20) / 86_400_000);
const DAY = 86_400;
const UTC9 = 9 * 3600;
const SHEET = 'https://docs.google.com/spreadsheets/d/19NUeKGgrOprVmuYos0m6I6Bx0Q_JqtHi6aLGqnlLnvA';
const PACKAGE_GID = 1644730112;
const UMAPYOI = 'https://umapyoi.net/api/v1';
const GAMETORA = 'https://gametora.com/data';

const dayOfTs = (ts) => Math.floor((ts + UTC9) / DAY);
const dayOfYmd = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / (DAY * 1000));
const get = async (url, type = 'json') => {
  const r = await fetch(url);
  if (!r.ok) throw Error(`${r.status}: ${url}`);
  return type === 'json' ? r.json() : r.text();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const noticeUrl = (id) => `https://umamusume.jp/news/detail?id=${id}`;

// ---------- 공통: 일본어 이름 → 한국어 ----------
const z2h = (s) => s.normalize('NFKC');
const KO = [
  [/(\d{4})年/g, '$1년 '],
  [/第(\d+)R/g, ' 제$1R'],
  [/第(\d+)弾/g, ' 제$1탄'],
  ['1年目/2年目リリース', '1·2년 차 출시'],
  ['リリース年別', '출시 연도별'],
  ['リリース時期別', '출시 시기별'],
  ['スタートダッシュガチャ', '스타트 대시 가챠'],
  ['新春ガチャ', '신춘 가챠'],
  ['TVアニメ第3期放送記念ガチャ', 'TV 애니메이션 3기 방송 기념 가챠'],
  ['TVアニメ3期放送記念ガチャ', 'TV 애니메이션 3기 방송 기념 가챠'],
  ['劇場版『ウマ娘』公開記念ガチャ', '극장판 우마무스메 개봉 기념 가챠'],
  ['夏休みガチャ', '여름방학 가챠'],
  ['クリスマスガチャ', '크리스마스 가챠'],
  ['巳年ガチャ', '뱀의 해 가챠'],
  ['午年ガチャ', '말의 해 가챠'],
  ['新育成シナリオ応援ガチャ', '신규 육성 시나리오 응원 가챠'],
  ['凱旋門賞ガチャ', '개선문상 가챠'],
  ['ライブ記念ガチャ', ' 라이브 기념 가챠'],
  ['ライブガチャ', ' 라이브 가챠'],
  ['賢さガチャ', '지능 가챠'],
  ['スピードガチャ', '스피드 가챠'],
  ['スタミナガチャ', '스태미나 가챠'],
  ['パワーガチャ', '파워 가챠'],
  ['根性ガチャ', '근성 가챠'],
  ['ガチャ', ' 가챠'],
];
const toKo = (s) => {
  let out = z2h(s);
  for (const [from, to] of KO) out = typeof from === 'string' ? out.split(from).join(to) : out.replace(from, to);
  return out.replace(/\s+/g, ' ').replace(/\s+가챠/g, ' 가챠').trim();
};

/** 확정 가챠 공지 제목 → 레인별 한국어 이름 */
function confirmedName(title, lane) {
  let t = z2h(title).replace(/開催!?$/, '').trim();
  const prefix = lane === 'train' ? '★3 확정' : 'SSR 확정';
  // 「トゥインクルコレクション プリティーダービーガチャとSSR確定賢さガチャ」 → 확정 가챠 부분만
  const twinkle = t.match(/と(SSR確定\S+ガチャ)$/);
  if (twinkle) t = twinkle[1];
  // 「★3確定〇〇」と「SSR確定〇〇」
  const pair = t.match(/「(★3確定[^」]+)」と「(SSR確定[^」]+)」/);
  if (pair) t = lane === 'train' ? pair[1] : pair[2];
  t = t.replace(/「★3確定」「SSR確定」/, ' ').replace(/^★3確定\s*/, '').replace(/^SSR確定\s*/, '');
  return `${prefix} ${toKo(t)}`.replace(/\s+/g, ' ').trim();
}

/** 공지 HTML → 글자 */
const plain = (html) =>
  html
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t　]+/g, ' ');

/** 일본 날짜(YYYY/M/D) → 한국 기준 날짜 글자 (서버 간격 476일을 더한다). 범위 글은 한국 기준으로 보여 준다 */
const krYmd = (s) => {
  const d = new Date((ymd(s) + GAP) * DAY * 1000);
  return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};
const ymd = (s) => {
  const [y, m, d] = s.split('/').map(Number);
  return dayOfYmd(y, m, d);
};

// ---------- 1) 유료 선택권 패키지 (보상 시트) ----------
function csvRows(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const sheetDay = (s) => {
  const m = s.match(/(\d{2})\.\s*(\d{2})\.\s*(\d{2})/);
  return m ? dayOfYmd(2000 + Number(m[1]), Number(m[2]), Number(m[3])) : null;
};

// 회차별 고를 수 있는 범위. 일본 공식 공지(판매·캠페인 공지)에 적힌 그대로이고, 유료 팩과 기념 미션 보상은 이름이 같은 같은 선택권이다.
// to = 이 날까지 가챠로 출시된 카드, exclude = 공지의 「交換対象外」 ★3 ([의상]이름). 하프 애니버서리는 범위를 적은 공지가 없다
const NEWS_URL = (id) => `https://umamusume.jp/news/detail?id=${id}`;
const JP = '[王者の喊声]ジャングルポケット', GD = '[Regina dei fiori]ジェンティルドンナ', OF = '[総攬]オルフェーヴル', SL = '[緋想の誓衣]スティルインラブ', OG = '[シンデレラグレイ]オグリキャップ', SG = '[Sunlit Outsider]ステイゴールド', AE = '[The Changer]アーモンドアイ';
// sale = 일본 판매 기간 [시작일 12:00, 끝나는 날 4:59, 공지]. 4:59에 끝나서 실제 마지막 판매일은 그 전날이다
const SELECT_SCOPE = {
  '1주년|train': { to: '2021/12/31', notice: 641 },
  '1주년|support': { to: '2021/12/31', notice: 641 },
  '2주년|train': { to: '2022/12/31', notice: 1194 },
  '2주년|support': { to: '2022/12/31', notice: 1194 },
  '2.5주년|train': { to: '2023/7/31', notice: 1474 },
  '2.5주년|support': { to: '2023/7/31', notice: 1474 },
  '3주년|train': { to: '2024/1/31', notice: 1795 },
  '3주년|support': { to: '2024/1/31', notice: 1795 },
  // ★3은 2024/6/13·8/24 가챠 공지의 「この日以降に登場する★3引換券の交換対象外」를 적용
  '3.5주년|train': { to: '2024/7/31', exclude: [JP, GD], notice: 2098, sale: ['2024/8/24', '2024/10/1', 2089] },
  // 처음 공지는 2024/7/31이었지만 게임 안 설정(2024/8/14)을 그대로 사양으로 한다는 정정 공지
  '3.5주년|support': { to: '2024/8/14', notice: 2099, sale: ['2024/8/24', '2024/10/1', 2089] },
  '4주년|train': { to: '2025/1/31', exclude: [JP, GD], notice: 2399, sale: ['2025/2/24', '2025/4/1', 2418] },
  '4주년|support': { to: '2025/1/31', notice: 2399, sale: ['2025/2/24', '2025/4/1', 2418] },
  '4.5주년|train': { to: '2025/7/31', exclude: [JP, GD, OF], notice: 2709, sale: ['2025/8/24', '2025/9/30', 2720] },
  '4.5주년|support': { to: '2025/7/31', notice: 2709, sale: ['2025/8/24', '2025/9/30', 2720] },
  '5주년|train': { to: '2026/1/31', exclude: [JP, GD, OF, SL, OG, SG], notice: 3088, sale: ['2026/2/24', '2026/3/31', 3089] },
  '5주년|support': { to: '2026/1/31', notice: 3088, sale: ['2026/2/24', '2026/3/31', 3089] },
  // WebStore 공지(3399)는 2025/7/31로 적었지만 게임 안 캠페인 공지(3407)와 ぱかライブ 요약(3415)은 2026/7/31
  '5.5주년|train': { to: '2026/7/31', exclude: [JP, GD, OF, SL, OG, SG, AE], notice: 3407, sale: ['2026/8/24', '2026/9/30', 3407] },
  '5.5주년|support': { to: '2026/7/31', notice: 3407, sale: ['2026/8/24', '2026/9/30', 3407] },
};

/** [의상]이름 → 카드 ID (gametora). 못 찾으면 null */
const nameKey = (lane, title, name) => `${lane}:${z2h(`${title}|${name}`).replace(/[\[\]\s]/g, '')}`;
function idOf(lane, full) {
  const m = z2h(full.trim()).match(/^\[(.+)\](.+)$/);
  return m ? CARD_IDS.get(nameKey(lane, m[1], m[2])) ?? null : null;
}

/** 선택권 범위 → { scope 글, rules, 출처 } */
function selectScope(anniv, lane) {
  const x = SELECT_SCOPE[`${anniv}|${lane}`];
  if (!x) return { scope: null, rules: null, url: null, sale: null };
  const top = lane === 'train' ? '★3' : 'SSR';
  const exclude = (x.exclude ?? []).map((n) => idOf(lane, n)).filter((id) => id !== null);
  const scope = `${krYmd(x.to)}까지 가챠로 출시된 ${top}${x.exclude ? ` (${x.exclude.length}종 제외)` : ''}`;
  const sale = x.sale ? { startJp: ymd(x.sale[0]), endJp: ymd(x.sale[1]) - 1 } : null;
  return { scope, rules: [{ label: null, from: null, to: ymd(x.to), exclude, note: null }], url: NEWS_URL(x.notice), sale };
}

async function paidSelectTickets() {
  const text = await get(`${SHEET}/gviz/tq?tqx=out:csv&gid=${PACKAGE_GID}`, 'text');
  const items = [];
  csvRows(text).forEach((r, i) => {
    const [a, b, name, jewels] = r;
    const m = name?.match(/^(.+주년) 기념 (3성|SSR) 선택권\((.+)\)$/);
    if (!m) return;
    const startJp = sheetDay(a);
    const startKr = sheetDay(b);
    if (startJp === null || startKr === null) return;
    const lane = m[2] === '3성' ? 'train' : 'support';
    const extra = selectScope(m[1], lane);
    items.push({
      id: `paid-select-${lane}-${startJp}-${m[3]}`,
      lane,
      kind: 'select',
      paid: true,
      name: `${m[1]} 기념 ${lane === 'train' ? '★3' : 'SSR'} 선택권`,
      how: `${m[3]} 패키지 (쥬얼 ${jewels}개 포함, 1회 구매)`,
      // 판매 기간을 공지로 확인한 회차는 일본 판매 기간에 서버 간격(476일)을 더한다. 아니면 시트의 한국 시작일만
      startJp: extra.sale?.startJp ?? startJp,
      endJp: extra.sale?.endJp ?? null,
      startKr: extra.sale ? extra.sale.startJp + GAP : startKr,
      endKr: extra.sale ? extra.sale.endJp + GAP : null,
      krConfirmed: false,
      count: 1,
      scope: extra.scope,
      rules: extra.rules,
      // 범위를 확인한 회차는 그 공략 글. 아니면 출처 이름(보상 시트)만 보여 주고 링크하지 않는다
      url: extra.url,
      sourceLabel: extra.url ? '일본 공식 공지' : '보상 시트',
    });
  });
  return items;
}

// ---------- 2) 무료 선택권·확정권 (기존 보상 자료) ----------
function eventKo(name) {
  return z2h(name)
    .replace(/\n/g, ' ')
    .replace(/(\d+)万ダウンロード突破!.*$/, '$1만 다운로드 돌파 기념 선물')
    .replace(/「The Game Awards 2025」Best Mobile Game受賞記念プレゼント!/, 'The Game Awards 2025 수상 기념 선물')
    .replace(/^이벤트 교환소 #\d+ · .*$/, '이벤트 교환소')
    .replace(/Half Anniversary/, '하프 애니버서리')
    .replace(/(\d(?:\.\d)?)(?:st|nd|rd|th) Anniversary/, '$1주년')
    .replace(/記念ミッション/, ' 기념 미션 ')
    .replace(/第(\d+)弾/, '제$1탄')
    .replace(/\s+/g, ' ')
    .trim();
}
function ticketKo(key) {
  const k = z2h(key);
  let m = k.match(/^(.+?) SSR引換券$/);
  if (m) return { lane: 'support', kind: 'select', name: `${eventKo(m[1])} SSR 선택권` };
  m = k.match(/^SSRメイクデビューガチャ第(\d+)R$/);
  if (m) return { lane: 'support', kind: 'random', name: `SSR 확정 메이크 데뷔 가챠 제${m[1]}R 티켓` };
  m = k.match(/^★3メイクデビューガチャ第(\d+)R$/);
  if (m) return { lane: 'train', kind: 'random', name: `★3 확정 메이크 데뷔 가챠 제${m[1]}R 티켓` };
  return null;
}
async function freeTickets() {
  const { rows } = JSON.parse(await fs.readFile('lib/data/rewards.json', 'utf8'));
  const items = [];
  for (const r of rows) {
    for (const [key, n] of Object.entries(r.specialTickets ?? {})) {
      const t = ticketKo(key);
      if (!t) continue;
      const anniv = t.kind === 'select' ? t.name.match(/^(\d(?:\.\d)?주년)/)?.[1] : null;
      const sc = anniv ? selectScope(anniv, t.lane) : { scope: null, rules: null };
      items.push({
        id: `free-${r.id}-${t.lane}-${t.kind}`,
        ...t,
        paid: false,
        how: eventKo(r.name),
        startJp: r.startJp,
        endJp: r.endJp ?? null,
        startKr: r.startJp + GAP,
        endKr: r.endJp != null ? r.endJp + GAP : null,
        krConfirmed: false,
        count: n,
        scope: sc.scope,
        rules: sc.rules,
        url: sc.url ?? r.reference,
        sourceLabel: sc.url || r.reference.includes('umamusume.jp') ? '일본 공식 공지' : r.reference.includes('uma.guide') ? 'uma.guide' : 'GameTora',
      });
    }
  }
  return items;
}

// ---------- 3) 확정 가챠 · 셀렉트 스텝업 (umapyoi 가챠 목록 + 개별 공식 공지) ----------
async function gametoraFiles(keys) {
  const manifest = await get(`${GAMETORA}/manifests/umamusume.json`);
  return Promise.all(keys.map((k) => get(`${GAMETORA}/umamusume/${k}.${manifest[k]}.json`)));
}

const TYPE = { スピード: ['speed', '스피드'], スタミナ: ['stamina', '스태미나'], パワー: ['power', '파워'], 根性: ['guts', '근성'], 賢さ: ['intelligence', '지능'] };

/**
 * 확정 가챠에서 나오는 ★3·SSR 범위 → { scope 글, rules }.
 * 변형이 여러 개(출시 연도별 등)면 문장마다 규칙 하나. 여름·크리스마스 의상, 애니 등장 캐릭터 "일부"처럼
 * 자료로 가를 수 없는 조건이면 rules를 비워 글로만 보여 준다. startJp = 가챠 시작일(캐릭터 지정 가챠의 출시 기준)
 */
function confirmedScope(text, lane, startJp) {
  const t = z2h(text);
  const texts = [];
  const rules = [];
  let listable = true;
  const unit = lane === 'train' ? '명' : '장';
  const push = (text1, rule) => {
    if (texts.includes(text1)) return;
    texts.push(text1);
    rules.push(rule);
  };
  // 1) 「★3育成ウマ娘は2024/1/1から2026/1/31までに開催されたガチャでリリースされた…が出現します」
  const re = lane === 'train' ? /★3育成ウマ娘は[^。\n]*が出現します/g : /SSRサポートカードは[^。\n]*が出現します/g;
  for (const [x] of t.matchAll(re)) {
    const range = x.match(/(\d{4}\/\d+\/\d+)から(\d{4}\/\d+\/\d+)までに開催/);
    const until = x.match(/(\d{4}\/\d+\/\d+)(?: \d+:\d+)?までに開催/);
    if (!range && !until) continue;
    const type = x.match(/(スピード|スタミナ|パワー|根性|賢さ)タイプ/);
    const parts = [range ? `${krYmd(range[1])}~${krYmd(range[2])} 출시` : `${krYmd(until[1])}까지 출시`];
    if (type) parts.push(`${TYPE[type[1]][1]} 타입`);
    if (x.includes('夏に関連した衣装')) { parts.push('여름 의상'); listable = false; }
    if (x.includes('クリスマスに関連した衣装')) { parts.push('크리스마스 의상'); listable = false; }
    push(parts.join(' · '), { label: null, from: range ? ymd(range[1]) : null, to: ymd(range ? range[2] : until[1]), types: type ? [TYPE[type[1]][0]] : null });
  }
  // 2) 「2022/8/19までに登場した育成ウマ娘が対象です」「2024/1/31までに開催されたガチャでリリースされたサポートカードが対象です」
  const target = lane === 'train' ? '育成ウマ娘' : 'サポートカード';
  for (const m of t.matchAll(new RegExp(`(\\d{4}/\\d+/\\d+)(?: \\d+:\\d+)?までに(?:登場した|開催されたガチャでリリースされた)${target}が対象`, 'g'))) {
    push(`${krYmd(m[1])}까지 출시`, { label: null, from: null, to: ymd(m[1]), types: null });
  }
  // 3) 카드를 직접 적은 목록: ■登場する育成ウマ娘 / ■対象ウマ娘 / ■第1R対象サポートカード …
  if (!rules.length) {
    const head = lane === 'train' ? /■(?:登場する育成ウマ娘|対象(?:育成)?ウマ娘)\n/g : /■(?:登場するサポートカード|(第\d+R)?対象サポートカード)\n/g;
    for (const m of t.matchAll(head)) {
      const cards = [];
      const chars = [];
      for (const l of t.slice(m.index + m[0].length).split('\n')) {
        const raw = l.trim();
        if (!raw || raw.startsWith('※')) break;
        const top = lane === 'train' ? /^★★★\s*/ : /^SSR\s*/;
        const low = lane === 'train' ? /^★★?\s+\[/ : /^S?R\s+\[/;
        if (low.test(raw) && !top.test(raw)) continue;
        const x = raw.replace(top, '').replace(/^★+\s*/, '');
        if (/^\[.+\].+$/.test(x)) cards.push(x);
        else if (/^[^\s\[\]■]{2,20}$/.test(x) && lane === 'train') chars.push(x);
        else break;
      }
      const label = m[1] ? toKo(m[1]).trim() : null;
      if (cards.length) push(`${label ? `${label} ` : ''}지정 ${cards.length}${unit}`, { label, ids: cards.map((n) => idOf(lane, n)).filter((id) => id !== null) });
      else if (chars.length) push(`지정 캐릭터 ${chars.length}명 (다른 의상 포함)`, { label: null, to: startJp - 1, chars: chars.map((n) => CHAR_IDS.get(n)).filter(Boolean) });
    }
  }
  // 4) 애니·극장판 등장 캐릭터 "일부" (목록 비공개)
  if (!rules.length && new RegExp(`登場したキャラの${target}の一部が対象`).test(t)) {
    texts.push(t.includes('劇場版') ? '극장판 등장 캐릭터 일부 (목록은 게임 안에서만 공개)' : 'TV 애니메이션 등장 캐릭터 일부 (목록은 게임 안에서만 공개)');
    listable = false;
  }
  return { scope: texts.length ? texts.join(' / ') : null, rules: listable && rules.length ? rules : null };
}

function stepUpLane(text, lane, cardIds) {
  const label = lane === 'train' ? '★3セレクトステップアップガチャ' : 'SSRセレクトステップアップガチャ';
  const t = z2h(text);
  // 周回数: 「…は(お一人様)N周限定」, 추가 공지(N周限定→M周限定)가 있으면 큰 값
  let laps = 0;
  for (const m of t.matchAll(new RegExp(`${label}」?(?:は)?(?:お一人様)?\\s*(\\d)周限定(?:→(\\d)周限定)?`, 'g'))) laps = Math.max(laps, Number(m[1]), Number(m[2] ?? 0));
  if (!laps) for (const m of t.matchAll(/(\d)周限定/g)) laps = Math.max(laps, Number(m[1]));
  if (!laps) laps = 1;
  // 단계표: 「ステップの内容」 뒤에서 이 레인 표만
  const body = t.slice(t.indexOf('ステップの内容'));
  // 두 레인을 한 공지에 적은 경우에만 표 앞에 레인 이름이 붙는다 (주의 사항의 이름은 표 뒤에 있다)
  const at = body.indexOf(label);
  const firstStep = body.search(/STEP1\s*[\d,]+\s*個/);
  const own = at >= 0 && at < body.lastIndexOf('STEP5') && (at < firstStep || body.indexOf(label === '★3セレクトステップアップガチャ' ? 'SSRセレクトステップアップガチャ' : '★3セレクトステップアップガチャ') >= 0) ? body.slice(at) : body;
  const steps = [];
  const re = /STEP(\d)\s*([\d,]+)\s*個([\s\S]*?)(?=STEP\d\s*[\d,]+\s*個|育成ウマ娘\s|サポートカード\s\d|$)/g;
  for (const m of own.matchAll(re)) {
    if (steps.length === 5) break;
    const desc = m[3];
    steps.push({ cost: Number(m[2].replace(/,/g, '')), bonus: /選択/.test(desc) ? 'pick' : /以上/.test(desc) ? 'mid' : 'top' });
  }
  const topLabel = lane === 'train' ? '★3育成ウマ娘を対象' : 'SSRサポートカードを対象';
  const top = t.match(new RegExp(`(\\d{4}/\\d+/\\d+)(?: \\d+:\\d+)?までに開催されたガチャでリリースされた${topLabel}`));
  const low = t.match(lane === 'train' ? /★1育成ウマ娘と★2育成ウマ娘は(\d{4}\/\d+\/\d+)/ : /RサポートカードとSRサポートカードは(\d{4}\/\d+\/\d+)/);
  const excluded = [];
  const ex = lane === 'train' ? t.match(/対象外の育成ウマ娘\n([\s\S]*?)\n\s*\n/) : null;
  if (ex) {
    for (const line of ex[1].split('\n')) {
      const m = line.trim().match(/^\[(.+)\](.+)$/);
      if (!m) continue;
      const id = cardIds.get(`${lane}:${z2h(`${m[1]}|${m[2]}`).replace(/[\[\]\s]/g, '')}`);
      excluded.push({ id: id ?? null, name: `[${m[1]}]${m[2]}` });
    }
  }
  return { laps, steps, topCutoffJp: top ? ymd(top[1]) : null, lowCutoffJp: low ? ymd(low[1]) : null, excluded };
}

async function gachaItems() {
  const list = await get(`${UMAPYOI}/gacha`);
  const cardIds = CARD_IDS;
  const kr = new Map(krSpecial.map((b) => [b.id, b]));

  // 같은 공지로 열린 가챠끼리 묶는다. 이미지 없는 단계·변형 가챠는 같은 종류·기간의 이미지로 공지를 찾는다
  const targets = list.filter((g) => g.type === 5 || g.type === 14);
  const groups = new Map();
  for (const g of targets) {
    const k = `${g.type}|${g.start_date}|${g.end_date}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(g);
  }
  const notices = new Map();
  const announceOf = (gs) => {
    const img = gs.find((g) => g.image_url)?.image_url;
    return img ? Number(img.match(/announce\/(\d+)/)[1]) : null;
  };
  for (const gs of groups.values()) {
    const id = announceOf(gs);
    if (id === null || notices.has(id)) continue;
    try {
      const n = await get(`${UMAPYOI}/news/${id}`);
      notices.set(id, { title: n.title, text: plain(n.message ?? '') });
    } catch (e) {
      console.warn('공지 못 읽음', id, e.message);
    }
    await sleep(120);
  }

  const confirmed = [];
  const stepUps = [];
  for (const gs of groups.values()) {
    const announce = announceOf(gs);
    const notice = notices.get(announce);
    if (!notice?.title) continue;
    const g0 = gs[0];
    const art = gs.find((g) => g.image_url)?.image_url ?? null;
    for (const lane of ['train', 'support']) {
      const members = gs.filter((g) => (g.card_type === 'Support Card' ? 'support' : 'train') === lane);
      if (!members.length) continue;
      if (g0.type === 5) {
        const t = z2h(notice.text);
        const paidJewels = Number(t.match(/有償ジュエル([\d,]+)個/)?.[1]?.replace(/,/g, '') ?? 0) || null;
        const limit = Number(t.match(/お一人様(\d+)回限/)?.[1] ?? 0) || null;
        const krb = members.map((m) => kr.get(m.id)).find(Boolean);
        const startJp = dayOfTs(g0.start_date);
        // 끝이 없는(상설) 가챠는 2038년 값이 들어 있다
        const endJp = g0.end_date > 2_000_000_000 ? null : dayOfTs(g0.end_date);
        const krEnd = krb && krb.end < 2_000_000_000 && krb.end - krb.start < 10 * 365 * DAY ? dayOfTs(krb.end) : null;
        confirmed.push({
          id: `confirmed-${lane}-${members[0].id}`,
          lane,
          kind: 'random',
          paid: true,
          name: confirmedName(notice.title, lane),
          nameJp: notice.title.replace(/開催！?$/, ''),
          how: [paidJewels ? `유료 쥬얼 ${paidJewels.toLocaleString('en-US')}개 10연` : null, limit ? `1인 ${limit}회` : null, members.length > 1 ? `${members.length}종` : null].filter(Boolean).join(' · '),
          startJp,
          endJp,
          // gametora 한국 자료의 상설 가챠 시작일은 한국서버 출시(2022-06-20)보다 앞선 임시값이다
          startKr: krb ? Math.max(dayOfTs(krb.start), KR_LAUNCH) : startJp + GAP,
          endKr: krb ? krEnd : endJp !== null ? endJp + GAP : null,
          krConfirmed: !!krb,
          count: 1,
          ...confirmedScope(notice.text, lane, startJp),
          url: noticeUrl(announce),
          sourceLabel: '일본 공식 공지',
        });
      } else {
        const lanePart = stepUpLane(notice.text, lane, cardIds);
        if (lanePart.steps.length !== 5 || lanePart.lowCutoffJp === null || lanePart.topCutoffJp === null) {
          console.warn('스텝업 표를 못 읽음', announce, lane, lanePart);
          continue;
        }
        // 시작일 = ★1·★2(R·SR) 범위 기준일(시작일 11:59). 재개최로 umapyoi 날짜가 바뀐 배너도 처음 개최일로 맞춘다
        const startJp = lanePart.lowCutoffJp;
        const period = z2h(notice.text).match(/開催期間\s*\d+\/\d+\s*\d+:\d+\s*~\s*(\d+)\/(\d+)\s*(\d+):(\d+)/);
        const sy = new Date(startJp * DAY * 1000).getUTCFullYear();
        const sm = new Date(startJp * DAY * 1000).getUTCMonth() + 1;
        const endJp = period ? dayOfYmd(Number(period[1]) < sm ? sy + 1 : sy, Number(period[1]), Number(period[2])) : dayOfTs(g0.end_date);
        stepUps.push({
          id: members[0].id,
          lane,
          name: lane === 'train' ? '★3 셀렉트 스텝업 가챠' : 'SSR 셀렉트 스텝업 가챠',
          nameJp: notice.title.replace(/開催！?$/, ''),
          startJp,
          endJp,
          startKr: startJp + GAP,
          endKr: endJp + GAP,
          art: members.find((m) => m.image_url)?.image_url ?? art,
          ...lanePart,
          url: noticeUrl(announce),
        });
      }
    }
  }
  return { confirmed, stepUps };
}

const [charCards, supportCards, krSpecial] = await gametoraFiles(['character-cards', 'support-cards', 'ko/gacha/special']);
const CARD_IDS = new Map();
// 일본어 캐릭터 이름 → 캐릭터 ID (캐릭터만 적은 확정 가챠용)
const CHAR_IDS = new Map(charCards.filter((c) => c.name_jp && c.char_id).map((c) => [z2h(c.name_jp), c.char_id]));
for (const c of charCards) if (c.card_id && c.title_jp && c.name_jp) CARD_IDS.set(nameKey('train', c.title_jp, c.name_jp), c.card_id);
for (const c of supportCards) if (c.support_id && c.title_ja && c.name_jp) CARD_IDS.set(nameKey('support', c.title_ja, c.name_jp), c.support_id);
const [paid, free, gacha] = await Promise.all([paidSelectTickets(), freeTickets(), gachaItems()]);
const items = [...paid, ...free, ...gacha.confirmed].sort((a, b) => a.startKr - b.startKr || a.id.localeCompare(b.id));
const stepUps = gacha.stepUps.sort((a, b) => a.startJp - b.startJp || a.lane.localeCompare(b.lane));
const output = {
  checkedAt: new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10),
  sources: {
    sheet: `${SHEET}/edit#gid=${PACKAGE_GID}`,
    umapyoi: `${UMAPYOI}/gacha`,
    gametora: 'https://gametora.com/ko/umamusume',
  },
  items,
  stepUps,
};
await fs.writeFile('lib/data/shop.json', `${JSON.stringify(output, null, 1)}\n`);
const tally = {};
for (const i of items) tally[`${i.lane}/${i.kind}/${i.paid ? 'paid' : 'free'}`] = (tally[`${i.lane}/${i.kind}/${i.paid ? 'paid' : 'free'}`] ?? 0) + 1;
console.log(JSON.stringify({ items: items.length, tally, stepUps: stepUps.map((s) => ({ id: s.id, lane: s.lane, startJp: s.startJp, laps: s.laps, steps: s.steps.map((x) => `${x.cost}/${x.bonus}`).join(' '), excluded: s.excluded.length })) }, null, 1));
