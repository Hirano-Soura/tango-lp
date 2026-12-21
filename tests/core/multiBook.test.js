// 混合の単語帳(?lang=all。Docs/26_Languages.md §5)の core 側: 言語の印と鍵・混合の形・今週枠・新語停止・誤答・回答ログの from・保存の関門。
// 規則の正は Knowledge の Code/単語帳言語混合/設計.md §3・§6・§7。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, nsOf, NS } from '../../core/word.js';
import { LANGS, MIXED, MIXED_LANGS } from '../../core/lang.js';
import { mergeBooks } from '../../core/multiBook.js';
import { emptyRecords, recordAnswer } from '../../core/review.js';
import { SCORE_SCHEMES, pickNext, prevDayCount, scoreSummary, lastAnsweredKey } from '../../core/scoreOrder.js';
import { studyOrder } from '../../core/studyOrder.js';
import { buildChoices } from '../../core/distractors.js';
import { toBackup, backupText, parseBackup, readBackup } from '../../core/backup.js';

/** @typedef {import('../../core/book.js').Book} Book */
/** @typedef {import('../../core/word.js').Word} Word */

const G = SCORE_SCHEMES['G-v2'];
const C = SCORE_SCHEMES['C-v1'];
const EN = LANGS.en;
const DE = LANGS.de;
const H = 3600 * 1000;
const NOW = Date.parse('2026-12-17T12:00:00');
const iso = (/** @type {number} */ ms) => new Date(ms).toISOString();
const noFrame = () => 0.99;

/**
 * @param {[string, string, string?][]} list [見出し語, 追加日, 意味]
 * @param {string} [pos]
 * @returns {Book}
 */
const bookOf = (list, pos = '名') => ({
  words: list.map(([en, , ja]) => ({ en, pos, ja: ja ?? en + 'の意味' })),
  added: Object.fromEntries(list.map(([en, d]) => [en + '|' + pos, d])),
  records: emptyRecords(),
  starred: [],
});

/**
 * @param {Book} b
 * @param {string} key
 * @param {'ok' | 'no'} o
 * @param {number} at
 * @returns {Book}
 */
const answer = (b, key, o, at) => ({ ...b, records: recordAnswer(b.records, key, o === 'ok', o === 'ok', iso(at), { scheme: 'G-v2', P: null }) });

// --- 言語の宣言 ----------------------------------------------------------------------------

test('混合の ID(all)は言語の ID に使えない予約語。混合にまとめる言語は画面で開ける言語で、宣言の順', () => {
  assert.equal(MIXED.id, 'all');
  assert.equal(Object.hasOwn(LANGS, MIXED.id), false);
  assert.deepEqual(MIXED_LANGS.map((l) => l.id), Object.values(LANGS).filter((l) => l.selectable).map((l) => l.id));
  assert.ok(MIXED_LANGS.length >= 2, '混合にまとめる言語が 2 つ以上ある(1 つでは混合の検査が空振りする)');
  // 混合のデータベースは、どの言語の単語帳とも別
  for (const l of Object.values(LANGS)) assert.notEqual(l.dbName, MIXED.dbName);
  for (const l of Object.values(LANGS)) assert.ok(l.short && l.short.length <= 2, `${l.id} の短い印`);
});

// --- 言語の印と鍵 --------------------------------------------------------------------------

test('印の無い語の鍵は今までどおり。印の付いた語は「言語:」を前に付ける', () => {
  const w = { en: 'also', pos: '副' };
  assert.equal(keyOf(w), 'also|副');
  assert.equal(nsOf(w), undefined);
  const tagged = { ...w, [NS]: 'de' };
  assert.equal(nsOf(tagged), 'de');
  assert.equal(keyOf(tagged), 'de:also|副');
  // 印は JSON に出ない(保存の形に入らない)
  assert.equal(JSON.stringify(tagged), JSON.stringify(w));
});

test('混合の形: 同じ鍵の語(英語の also と ドイツ語の also)を別の語にし、追加日・記録・印をそれぞれの言語の鍵で持つ', () => {
  let en = bookOf([['also', '2026-12-10'], ['hand', '2026-12-10']], '副');
  let de = bookOf([['also', '2026-12-14']], '副');
  en = { ...answer(en, 'also|副', 'ok', NOW - 50 * H), starred: ['also|副'] };
  const m = mergeBooks([{ lang: EN, book: en }, { lang: DE, book: de }]);
  assert.deepEqual(m.book.words.map(keyOf), ['en:also|副', 'en:hand|副', 'de:also|副']);
  assert.deepEqual(m.book.added, { 'en:also|副': '2026-12-10', 'en:hand|副': '2026-12-10', 'de:also|副': '2026-12-14' });
  assert.deepEqual(Object.keys(m.book.records.hist), ['en:also|副']);
  assert.deepEqual(Object.keys(m.book.records.log ?? {}), ['en:also|副']);
  assert.deepEqual(m.book.starred, ['en:also|副']);
  assert.deepEqual(m.origin.get('de:also|副'), { lang: DE, key: 'also|副' });
  assert.deepEqual(m.origin.get('en:also|副'), { lang: EN, key: 'also|副' });
  // 渡した単語帳の語には印を付けない(保存する単語帳の語のまま)
  assert.equal(nsOf(en.words[0]), undefined);
  assert.equal(keyOf(en.words[0]), 'also|副');
});

test('混合の形の語に答えても、もう一方の言語の同じ鍵の語の記録は変わらない(鍵が別)', () => {
  const m = mergeBooks([{ lang: EN, book: bookOf([['also', '2026-12-10']], '副') }, { lang: DE, book: bookOf([['also', '2026-12-10']], '副') }]);
  const de = /** @type {Word} */ (m.book.words.find((w) => nsOf(w) === 'de'));
  const r = recordAnswer(m.book.records, keyOf(de), true, true, iso(NOW), { scheme: 'G-v2', P: null, from: 'all' });
  assert.deepEqual(Object.keys(r.hist), ['de:also|副']);
  assert.deepEqual(m.origin.get(keyOf(de)), { lang: DE, key: 'also|副' });
});

test('混合の形は保存しない: 印の付いた語のある単語帳をバックアップの形にしようとすると止まる', () => {
  const m = mergeBooks([{ lang: EN, book: bookOf([['a', '2026-12-10']]) }]);
  assert.throws(() => toBackup(m.book, iso(NOW), EN), /混合/);
  assert.throws(() => backupText(m.book, iso(NOW), DE), /混合/);
  // 陽性対照: 元の単語帳は書ける
  assert.doesNotThrow(() => toBackup(bookOf([['a', '2026-12-10']]), iso(NOW), EN));
});

// --- スコア出題をまぜる ------------------------------------------------------------------------

test('今週枠: 言語ごとに最も新しい追加日から 6 日前までの語を合わせる(英語を先週だけ足し、ドイツ語を今週足した記録)', () => {
  // 英語は 12-09(水)に足したきり。ドイツ語は 12-15・12-16 に足した
  const en = bookOf([['enOld', '2026-12-02'], ['enWk', '2026-12-09']]);
  const de = bookOf([['deWk1', '2026-12-15'], ['deWk2', '2026-12-16']]);
  const m = mergeBooks([{ lang: EN, book: en }, { lang: DE, book: de }]);
  // 0.0 で今週枠を引く。未出題だけなので、枠の中で追加日の最も古い語 = 英語の先週の語
  const p = pickNext(m.book, { scheme: G, now: NOW, rng: () => 0 });
  assert.equal(p?.via, 'week');
  assert.equal(p?.item.key, 'en:enWk|名');
  // 陽性対照: 全言語で 1 つの「最も新しい追加日」(12-16)をとると、英語の 12-09 の語は枠から外れ、ドイツ語の語になる
  const one = { ...m.book, words: m.book.words.map((w) => ({ en: nsOf(w) + '_' + w.en, pos: w.pos, ja: w.ja })) };
  one.added = Object.fromEntries(m.book.words.map((w, i) => [keyOf(one.words[i]), m.book.added[keyOf(w)]]));
  assert.equal(pickNext(one, { scheme: G, now: NOW, rng: () => 0 })?.item.key, 'de_deWk1|名');
  // 英語の 12-02 の語は、英語の今週(12-03〜12-09)の外
  assert.notEqual(p?.item.key, 'en:enOld|名');
});

test('印の無い単語帳の今週枠は 1 つの束のまま(1 つの言語の単語帳の挙動は変わらない)', () => {
  const b = bookOf([['old', '2026-12-09'], ['wk1', '2026-12-10'], ['wk2', '2026-12-16']]);
  assert.equal(pickNext(b, { scheme: G, now: NOW, rng: () => 0 })?.item.key, 'wk1|名');
});

test('新語停止と前の学習日の問題数は、全言語の回答を合わせて数える', () => {
  const d16 = Date.parse('2026-12-16T12:00:00');
  let en = bookOf([['a', '2026-12-01'], ['new', '2026-12-02']]);
  let de = bookOf([['b', '2026-12-01'], ['c', '2026-12-01']]);
  en = answer(en, 'a|名', 'no', d16);
  de = answer(answer(de, 'b|名', 'no', d16 + 60 * 1000), 'c|名', 'no', Date.parse('2026-12-15T12:00:00'));
  const m = mergeBooks([{ lang: EN, book: en }, { lang: DE, book: de }]);
  // 前の学習日(12-16)は英語 1 問 + ドイツ語 1 問
  assert.equal(prevDayCount(m.book, NOW), 2);
  assert.equal(prevDayCount(en, NOW), 1);
  // 期限の来た語は 3 語(a・b・c)で、m = 1(案C)× 2 問を超えるので新語を出さない。英語だけなら 1 語 ≤ 1 問で新語を出す
  const rng = () => 0.1;
  assert.equal(pickNext(m.book, { scheme: C, now: NOW, rng })?.via, 'score');
  assert.equal(pickNext(en, { scheme: C, now: NOW, rng })?.via, 'new');
});

test('優先度の順・今日の残り・最後に答えた語は、全言語の語を並べて決める', () => {
  let en = bookOf([['e1', '2026-12-01']]);
  let de = bookOf([['d1', '2026-12-01']]);
  en = answer(en, 'e1|名', 'no', NOW - 20 * H);
  de = answer(de, 'd1|名', 'no', NOW - 200 * H);
  const m = mergeBooks([{ lang: EN, book: en }, { lang: DE, book: de }]);
  // 案C は x の大きい順: 長く空いたドイツ語の語が先
  assert.equal(pickNext(m.book, { scheme: C, now: NOW, rng: noFrame })?.item.key, 'de:d1|名');
  assert.equal(scoreSummary(m.book, C, NOW).due, 2);
  assert.equal(lastAnsweredKey(m.book), 'en:e1|名');
  // 出題順(回答数の少ない順など)も混合の形をそのまま並べられる(鍵は言語付き)
  assert.deepEqual(studyOrder(m.book, { order: 'oldest' }).map(keyOf), ['en:e1|名', 'de:d1|名']);
});

// --- 誤答 ------------------------------------------------------------------------------------

test('誤答は、出題した語と同じ言語の語から選ぶ(印の無い単語帳では今までどおり全部から)', () => {
  const en = bookOf([['hand', '2026-12-01', '手'], ['foot', '2026-12-01', '足'], ['head', '2026-12-01', '頭'], ['eye', '2026-12-01', '目'], ['ear', '2026-12-01', '耳']]);
  const de = bookOf([['Hand', '2026-12-01', '手のひら'], ['Fuß', '2026-12-01', '足首'], ['Kopf', '2026-12-01', '頭部'], ['Auge', '2026-12-01', '眼'], ['Ohr', '2026-12-01', '耳たぶ']]);
  const m = mergeBooks([{ lang: EN, book: en }, { lang: DE, book: de }]);
  const target = /** @type {Word} */ (m.book.words.find((w) => keyOf(w) === 'en:hand|名'));
  for (let i = 0; i < 30; i++) {
    const c = buildChoices(target, m.book.words, { useBuiltin: false });
    assert.ok(c.ok);
    for (const o of c.options) assert.equal(nsOf(o.word), 'en', `誤答「${o.word.en}」が英語の語`);
  }
  // 陽性対照: 言語で絞らずに渡す(印を外した全語)と、ドイツ語の語が誤答に入ることがある
  const flat = m.book.words.map((w) => ({ en: w.en, pos: w.pos, ja: w.ja }));
  const t2 = /** @type {Word} */ (flat.find((w) => w.en === 'hand'));
  let mixed = false;
  for (let i = 0; i < 60 && !mixed; i++) {
    const c = buildChoices(t2, flat, { useBuiltin: false });
    if (c.ok && c.options.some((o) => de.words.some((d) => d.en === o.word.en))) mixed = true;
  }
  assert.ok(mixed);
});

// --- 回答ログの from ---------------------------------------------------------------------------

test('回答ログ: 混合で出した回答だけが from: "all" を持ち、バックアップを書いて読んでも残る', () => {
  let b = bookOf([['a', '2026-12-01'], ['b', '2026-12-01']]);
  b = { ...b, records: recordAnswer(b.records, 'a|名', true, true, iso(NOW), { scheme: 'G-v2', P: 'new', from: MIXED.id }) };
  b = { ...b, records: recordAnswer(b.records, 'b|名', true, true, iso(NOW), { scheme: 'G-v2', P: 'new' }) };
  assert.equal(b.records.log?.['a|名'][0].from, 'all');
  assert.equal('from' in (b.records.log?.['b|名'][0] ?? {}), false);
  const back = parseBackup(backupText(b, iso(NOW), DE), { today: '2026-12-17', lang: DE });
  assert.equal(back.fatal, undefined);
  assert.equal(back.book?.records.log?.['a|名'][0].from, 'all');
  assert.equal('from' in (back.book?.records.log?.['b|名'][0] ?? {}), false);
  assert.deepEqual(back.warnings, []);
});

test('回答ログ: from が文字列でないログは読めないログとして捨てて知らせる(ほかの欄と同じ扱い)', () => {
  const b = bookOf([['a', '2026-12-01']]);
  const data = /** @type {any} */ (toBackup(b, iso(NOW), EN));
  data.records.log = { 'a|名': [{ t: iso(NOW), self: 1, hist: 1, scheme: 'G-v2', P: null, from: 3 }] };
  const r = readBackup(data, { today: '2026-12-17', lang: EN });
  assert.equal(r.book?.records.log?.['a|名'], undefined);
  assert.equal(r.warnings.length, 1);
});

// --- 記録の CSV -----------------------------------------------------------------------------------

test('記録の CSV: 混合の単語帳では先頭に言語の列を足す。渡さなければ今までと同じ列', async () => {
  const { allStats, statsCsv, CSV_COLUMNS } = await import('../../core/review.js');
  const m = mergeBooks([{ lang: EN, book: bookOf([['a', '2026-12-01']]) }, { lang: DE, book: bookOf([['b', '2026-12-01']]) }]);
  const stats = allStats(m.book.words, m.book.records);
  const plain = statsCsv(stats).split('\r\n');
  assert.equal(plain[0], CSV_COLUMNS.join(','));
  const withLang = statsCsv(stats, new Map(), (s) => (nsOf(s.w) === 'de' ? DE.name : EN.name)).split('\r\n');
  assert.equal(withLang[0], ['lang', ...CSV_COLUMNS].join(','));
  assert.deepEqual(withLang.slice(1).map((l) => l.split(',')[0]), ['英語', 'ドイツ語']);
});

test('混合でも、自分の語と鍵が同じ内蔵語彙は誤答に並べない(訳が違っても。Docs/21_Quiz.md §2)', () => {
  const en = bookOf([['hand', '2026-12-10', '手'], ['budget', '2026-12-10', '予算'], ['river', '2026-12-10', '雲'], ['cloud', '2026-12-10', '雲']]);
  // river と cloud は訳が同じで片方しか使えないので、3 つ目の誤答は必ず内蔵語彙から選ぶ。自分の budget とは訳が違い、語義も重ならない内蔵の budget と、ほかの内蔵語彙
  const builtin = [{ en: 'budget', pos: '名', ja: '経費の見積もり' }, { en: 'table', pos: '名', ja: '机' }];
  const m = mergeBooks([{ lang: EN, book: en }, { lang: DE, book: bookOf([['Hund', '2026-12-10', '犬']]) }]);
  const target = /** @type {Word} */ (m.book.words.find((w) => w.en === 'hand'));
  let sawBuiltin = 0;
  for (let i = 0; i < 40; i++) {
    const c = buildChoices(target, m.book.words, { builtin });
    assert.ok(c.ok);
    assert.ok(c.options.filter((o) => o.word.en === 'budget').length <= 1, 'budget が 2 つ並んだ');
    if (c.options.some((o) => o.source === 'builtin')) sawBuiltin++;
  }
  assert.ok(sawBuiltin > 0, '内蔵語彙を 1 度も使わず、検査が空振りしている');
});
