// 混合の単語帳(?lang=all。Docs/26_Languages.md §5)の画面の外側: URL の読み方・言語の切り替えの行き先・
// 読んでから書く保存(update)・混合の設定のデータベース。IndexedDB は fake-indexeddb で代える。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { openStorage } from '../../app/storage.js';
import { pickLang, isMixedPage, pickTab, pageHref, PAGES, IS_MIXED, LANG, BOOK_LANGS, MIXED_DB_NAME } from '../../app/lang.js';
import { LANGS, DEFAULT_LANG, MIXED, MIXED_LANGS } from '../../core/lang.js';
import { recordAnswer } from '../../core/review.js';
import { toggleStar } from '../../core/book.js';
import { mergeBooks } from '../../core/multiBook.js';
import { keyOf } from '../../core/word.js';

/** @typedef {import('../../core/book.js').Book} Book */

const TODAY = '2026-12-21';
const NOW = '2026-12-21T09:00:00.000Z';

/** @returns {Book} */
const sample = () => ({
  words: [{ en: 'also', pos: '副', ja: 'もまた' }, { en: 'hand', pos: '名', ja: '手' }],
  added: { 'also|副': '2026-12-17', 'hand|名': '2026-12-17' },
  records: { hist: {}, self: {}, last: {}, log: {} },
  starred: [],
});

/**
 * @param {Book} b
 * @param {string} key
 * @param {string} at
 */
const answered = (b, key, at) => ({ ...b, records: recordAnswer(b.records, key, true, true, at, { scheme: 'G-v2', P: null }) });

// --- URL ----------------------------------------------------------------------------------------

test('?lang=all だけが混合のページ。裸の URL・?lang=en は英語、知らない値は英語(今までどおり)', () => {
  assert.equal(isMixedPage('?lang=all'), true);
  assert.equal(isMixedPage('?lang=all&tab=list'), true);
  for (const s of ['', '?lang=', '?lang=en', '?lang=de', '?lang=ALL', '?lang=xx', '?tab=all']) assert.equal(isMixedPage(s), false, s);
  // 混合の ID は言語として読まない(pickLang は英語に戻す)
  assert.equal(pickLang('?lang=all'), DEFAULT_LANG);
  // Node で読み込んだとき(location が無い)は英語の単語帳のページ
  assert.equal(IS_MIXED, false);
  assert.equal(LANG, DEFAULT_LANG);
  assert.deepEqual(BOOK_LANGS, [DEFAULT_LANG]);
});

test('&tab= で開いたときのタブを選ぶ。知らない値と無いときは null', () => {
  assert.equal(pickTab('?lang=de&tab=add'), 'add');
  assert.equal(pickTab('?tab=list'), 'list');
  for (const s of ['', '?lang=de', '?tab=', '?tab=foo', '?tab=ADD']) assert.equal(pickTab(s), null, s);
});

test('言語の切り替えの行: 混合が先、続けて画面で開ける言語を宣言の順に並べる。行き先は ?lang=<id>&tab=<タブ>', () => {
  assert.deepEqual(PAGES.map((p) => p.id), [MIXED.id, ...MIXED_LANGS.map((l) => l.id)]);
  assert.ok(PAGES.length >= 3);
  assert.equal(pageHref('de', 'list'), '?lang=de&tab=list');
  assert.equal(pageHref(MIXED.id), '?lang=all');
  // どの行き先も、開くとそのページになる(行き先の URL を読み戻す)
  for (const p of PAGES) {
    const href = pageHref(p.id, 'stats');
    assert.equal(pickTab(href), 'stats');
    if (p.id === MIXED.id) assert.equal(isMixedPage(href), true);
    else assert.equal(pickLang(href), LANGS[p.id]);
  }
});

// --- 読んでから書く保存 ------------------------------------------------------------------------------

test('update: 2 つのタブ(同じデータベースを 2 回開いた保存層)で順に答えても、両方の回答が残る', async () => {
  const factory = new IDBFactory();
  const a = await openStorage(factory, { now: () => NOW });
  await a.save(sample());
  const b = await openStorage(factory, { now: () => NOW });
  // どちらのタブも、開いたときの単語帳(回答なし)を画面に持っている
  const seenByA = (await a.load(TODAY)).book;
  await b.update(TODAY, (book) => answered(book, 'also|副', '2026-12-21T09:01:00.000Z'));
  const back = await a.update(TODAY, (book) => answered(book, 'hand|名', '2026-12-21T09:02:00.000Z'));
  assert.deepEqual(Object.keys(back.records.log ?? {}).sort(), ['also|副', 'hand|名']);
  assert.deepEqual(Object.keys((await b.load(TODAY)).book.records.log ?? {}).sort(), ['also|副', 'hand|名']);
  // 陽性対照: 画面に持っている単語帳で全体を上書きする save では、もう一方のタブの回答が消える
  await a.save(answered(seenByA, 'hand|名', '2026-12-21T09:03:00.000Z'));
  assert.deepEqual(Object.keys((await b.load(TODAY)).book.records.log ?? {}), ['hand|名']);
  a.close();
  b.close();
});

test('update: 渡した関数が投げたら何も書かず、その誤りを返す。読めない中身は上書きしない', async () => {
  const factory = new IDBFactory();
  const s = await openStorage(factory, { now: () => NOW });
  await s.save(sample());
  await assert.rejects(s.update(TODAY, () => { throw new Error('わざと'); }), /わざと/);
  assert.deepEqual((await s.load(TODAY)).book.records.log, {});
  // 読めない中身(ドイツ語の単語帳として開いた英語の単語帳): 渡した関数を呼ばず、保存してある中身も変えない
  const de = await openStorage(factory, { name: LANG.dbName, lang: LANGS.de, now: () => NOW });
  let called = false;
  await assert.rejects(de.update(TODAY, (book) => { called = true; return book; }), /読めません/);
  assert.equal(called, false);
  assert.deepEqual((await s.load(TODAY)).book.words, sample().words);
  de.close();
  // null を返したら何も書かず、読んだ単語帳を返す
  assert.deepEqual((await s.update(TODAY, () => null)).words, sample().words);
  // 何も保存していなければ空の単語帳を渡す
  const empty = await openStorage(new IDBFactory(), { now: () => NOW });
  const r = await empty.update(TODAY, (book) => ({ ...book, starred: ['x'] }));
  assert.deepEqual(r.words, []);
  s.close();
  empty.close();
});

test('update: 印の付け外しも、ほかのタブの回答を消さない', async () => {
  const factory = new IDBFactory();
  const a = await openStorage(factory, { now: () => NOW });
  await a.save(sample());
  const b = await openStorage(factory, { now: () => NOW });
  await b.update(TODAY, (book) => answered(book, 'also|副', NOW));
  const r = await a.update(TODAY, (book) => toggleStar(book, 'hand|名'));
  assert.deepEqual(r.starred, ['hand|名']);
  assert.deepEqual(Object.keys(r.records.log ?? {}), ['also|副']);
  a.close();
  b.close();
});

// --- 混合のページの書き戻し -------------------------------------------------------------------------------

test('混合で答えた回答は、元の言語の単語帳にだけ、元の鍵で 1 件増える(app/main.js の updateOne と同じ流れ)', async () => {
  const factory = new IDBFactory();
  const stores = await Promise.all(MIXED_LANGS.map((lang) => openStorage(factory, { lang, now: () => NOW })));
  // どの言語の単語帳にも also|副 を置く(同じ鍵)
  for (const s of stores) await s.save(sample());
  const books = await Promise.all(stores.map(async (s) => (await s.load(TODAY)).book));
  const merged = mergeBooks(MIXED_LANGS.map((lang, i) => ({ lang, book: books[i] })));
  const last = MIXED_LANGS.length - 1;
  const target = merged.book.words.filter((w) => w.en === 'also')[last];
  const o = /** @type {import('../../core/multiBook.js').Origin} */ (merged.origin.get(keyOf(target)));
  assert.equal(o.lang, MIXED_LANGS[last]);
  const i = MIXED_LANGS.indexOf(o.lang);
  await stores[i].update(TODAY, (b) => ({ ...b, records: recordAnswer(b.records, o.key, true, true, NOW, { scheme: 'G-v2', P: 'new', from: MIXED.id }) }));
  const after = await Promise.all(stores.map(async (s) => (await s.load(TODAY)).book));
  after.forEach((b, j) => {
    if (j === i) assert.deepEqual(b.records.log?.['also|副'], [{ t: NOW, self: 1, hist: 1, scheme: 'G-v2', P: 'new', from: 'all' }]);
    else assert.deepEqual(b.records.log, {}, MIXED_LANGS[j].id);
  });
  // どのデータベースにも、言語の付いた鍵は書かれない
  for (const b of after) for (const k of Object.keys(b.added)) assert.doesNotMatch(k, /^[a-z]+:/);
  // 陽性対照: 混合の形をそのまま保存しようとすると止まる
  await assert.rejects(stores[0].save(merged.book), /混合/);
  stores.forEach((s) => s.close());
});

test('混合の設定は、どの言語の単語帳とも別のデータベースに置く(設定を変えても各言語の設定は変わらない)', async () => {
  const factory = new IDBFactory();
  assert.equal(MIXED_DB_NAME, MIXED.dbName);
  const mixed = await openStorage(factory, { name: MIXED_DB_NAME, now: () => NOW });
  const en = await openStorage(factory, { lang: LANGS.en, now: () => NOW });
  await mixed.saveSettings({ ...(await mixed.loadSettings()), studySource: 'C-v1', speechAuto: true });
  assert.equal((await en.loadSettings()).studySource, 'G-v2');
  assert.equal((await mixed.loadSettings()).studySource, 'C-v1');
  // 混合のデータベースには単語帳を置かない(読むと空)
  assert.deepEqual((await mixed.load(TODAY)).book.words, []);
  mixed.close();
  en.close();
});
