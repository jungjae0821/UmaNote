import { test } from "node:test";
import assert from "node:assert/strict";
import { cardOfArticle, cmArticleIds, isArticleFor, parseCmArticle } from "../lib/gamewith.ts";

const link = (id: number, label: string) => `<a href='https://gamewith.jp/uma-musume/article/show/${id}' class='x'>${label}</a>`;
const pick = (name: string, style: string, id: number) =>
  `<h3>${name}</h3><div class="uma_fix_table"><table><tr><th>おすすめ戦法</th><td>${style}</td></tr></table></div><p>설명</p>${link(id, `▶${name}の性能と評価`)}`;
const guide = (picks: string, cond = "<td>芝</td></tr><tr><th>コース</th><th>季節</th><th>天候/バ場状態</th></tr><tr><td>右</td><td>冬</td><td>昼・晴/良</td>") => `
  <title>【ウマ娘】チャンミ長距離のおすすめキャラと育成｜2026年12月 - ゲームウィズ</title>
  <table><tr><th>場所</th><th>距離</th><th>バ場</th></tr><tr><td>中山</td><td>2500m<br>(長距離)</td>${cond}</tr></table>
  <h2 id="a">12月チャンミのおすすめウマ娘</h2>${picks}
  <h3>おすすめウマ娘一覧</h3><table><tr><td>${link(9, "다른 카드")}</td></tr></table><h2>12月チャンミのおすすめスキル</h2>${pick("아님", "先行", 8)}`;
const jst = (iso: string) => Date.parse(`${iso}T12:00:00+09:00`) / 1000;
const cm = (start: string, race = {}) => ({ id: 51, start: jst(start), end: jst(start) + 6 * 86400, race: { track: 10005, distance: 2500, ground: 1, season: 4, ...race } });

test("모음 글에서 챔미 공략 글 번호만 찾는다", () => {
  const html = link(1, "▶チャンミ長距離のおすすめキャラと育成｜12月") + link(2, "チャンピオンズミーティングマイル 9月") + link(2, "チャンピオンズミーティングロング 7月") + link(3, "12月チャンミ先行育成論") + link(4, "星3引換券のおすすめ");
  assert.deepEqual(cmArticleIds(html), [1, 2]);
});

test("추천과 작전을 글 순서대로 읽고, 주석으로 가린 추천은 뺀다", () => {
  const got = parseCmArticle(guide(pick("シンボリルドルフ(ハロウィン)", "先行/差し", 11) + `<!--${pick("オグリキャップ", "先行", 12)}-->` + pick("サイレンススズカ", "大逃げ", 13)));
  assert.deepEqual(got?.picks, [
    { name: "シンボリルドルフ(ハロウィン)", article: 11, style: "선행·선입" },
    { name: "サイレンススズカ", article: 13, style: "대도주" },
  ]);
  assert.deepEqual(got?.unread, []);
  assert.deepEqual(got?.course, { track: "中山", distance: 2500, dirt: false, season: 4 });
});

test("추천 안의 소제목과 한데 묶인 추천을 구분한다", () => {
  const withNote = pick("A", "差し", 11).replace("<p>", "<h4>進化スキルがおすすめ</h4><p>");
  const grouped = `<h3>新たに追加されたおすすめウマ娘</h3>${(pick("B", "先行", 12) + pick("C", "差し", 13)).replaceAll("h3>", "h4>")}`;
  assert.deepEqual(parseCmArticle(guide(withNote + grouped))?.picks.map((p) => [p.name, p.article]), [["A", 11], ["B", 12], ["C", 13]]);
});

test("모르는 작전은 추측하지 않고 못 읽은 추천으로 남긴다", () => {
  const got = parseCmArticle(guide(pick("A", "先行", 11) + pick("B", "自在", 12)));
  assert.equal(got?.picks.length, 1);
  assert.deepEqual(got?.unread, ["B"]);
});

test("추천이 아직 없는 글은 쓰지 않는다", () => {
  assert.equal(parseCmArticle(guide("<p>準備中</p>")), null);
});

test("예전 글의 조건 표(芝・稍重, 계절이 마지막)도 읽는다", () => {
  const cond = "<td>芝・稍重</td></tr><tr><th>コース</th><th>天候/時間帯</th><th>季節</th></tr><tr><td>右・内</td><td>曇/昼</td><td>冬</td>";
  assert.equal(parseCmArticle(guide(pick("A", "先行", 11), cond))?.course.season, 4);
});

test("코스와 시기가 맞는 회차에만 붙인다", () => {
  const a = parseCmArticle(guide(pick("A", "先行", 11)))!;
  assert.equal(isArticleFor(cm("2026-12-21"), a), true);
  assert.equal(isArticleFor(cm("2027-02-18"), a), true, "점검으로 밀린 개최");
  assert.equal(isArticleFor(cm("2025-12-21"), a), false, "지난해 같은 코스");
  assert.equal(isArticleFor(cm("2026-12-21", { distance: 2400 }), a), false);
  assert.equal(isArticleFor(cm("2026-12-21", { track: 10006 }), a), false);
  assert.equal(isArticleFor(cm("2026-12-21", { ground: 2 }), a), false);
  assert.equal(isArticleFor(cm("2026-12-21", { season: 1 }), a), false);
});

test("평가 글을 이름과 성장률로 카드에 잇고, 겹치면 기초 능력까지 본다", () => {
  const html = (name: string, bonus: number[], five: number[]) =>
    `<title>【ウマ娘】${name}の評価とイベント</title><table><tr><td>星5</td>${five.map((n) => `<td>${n}</td>`).join("")}</tr></table><h3>${name}の成長率</h3><table><tr>${bonus.map((n) => `<td>+${n}%</td>`).join("")}</tr></table>`;
  const card = (card_id: number, stat_bonus: number[], five_star_stats: number[]) => ({ card_id, name_jp: "ホッコータルマエ", stat_bonus, five_star_stats });
  const cards = [card(1, [10, 10, 0, 0, 10], [1, 1, 1, 1, 1]), card(2, [15, 10, 0, 0, 5], [2, 2, 2, 2, 2]), card(3, [15, 10, 0, 0, 5], [3, 3, 3, 3, 3])];
  assert.equal(cardOfArticle(html("ホッコータルマエ", [10, 10, 0, 0, 10], [9, 9, 9, 9, 9]), cards), 1);
  assert.equal(cardOfArticle(html("ホッコータルマエ(水着)", [15, 10, 0, 0, 5], [3, 3, 3, 3, 3]), cards), 3);
  assert.equal(cardOfArticle(html("ホッコータルマエ(水着)", [15, 10, 0, 0, 5], [9, 9, 9, 9, 9]), cards), null);
  assert.equal(cardOfArticle(html("オグリキャップ", [10, 10, 0, 0, 10], [1, 1, 1, 1, 1]), cards), null);
});
