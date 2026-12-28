// 回答の記録の保存(T-5.20)。規則は Docs/22_Storage.md §4.1。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { openStorage } from '../../app/storage.js';
import { recordAnswer, emptyRecords } from '../../core/review.js';
import { deleteWord, emptyBook, moveKeys } from '../../core/book.js';
import { rowsOf } from '../../core/answerRows.js';

/** @typedef {import('../../core/book.js').Book} Book */

// ブラウザの大域の IDBKeyRange の代わり
globalThis.IDBKeyRange = IDBKeyRange;

const TODAY = '2026-12-28';
const T = (/** @type {number} */ h) => new Date(Date.UTC(2026, 11, 20, h)).toISOString();
/** @returns {Book} */
const book = () => ({
  words: [{ en: 'a', pos: '名', ja: 'あ' }, { en: 'b', pos: '動', ja: 'い' }],
  added: { 'a|名': '2026-12-01', 'b|動': '2026-12-01' }, records: emptyRecords(), starred: [],
});
/** @param {string} key @param {boolean} ok @param {boolean} self @param {string} at */
const ans = (key, ok, self, at) => (/** @type {Book} */ b) => ({ ...b, records: recordAnswer(b.records, key, ok, self, at, { scheme: 'G-v2', P: null }) });

test('回答を書くと、単語帳のログと同じ書き込みで 1 行増える。回答でない変更では増えない', async () => {
  const s = await openStorage(new IDBFactory());
  await s.save(book());
  await s.update(TODAY, ans('a|名', true, true, T(1)));
  const b = await s.update(TODAY, ans('b|動', false, false, T(2)));
  await s.update(TODAY, (x) => ({ ...x, starred: ['a|名'] }));
  const rows = await s.answers();
  assert.deepEqual(rows.map((r) => [r.key, r.answer, r.t]), [['a|名', 'ok', T(1)], ['b|動', 'no', T(2)]]);
  assert.deepEqual(rows, rowsOf(b.records), '行とログがずれない');
  // 書き込みが失敗したら、行も増えない
  await assert.rejects(s.update(TODAY, () => { throw new Error('x'); }));
  assert.equal((await s.answers()).length, 2);
  s.close();
});

test('syncAnswers: これまでのログを 1 度だけ写し、何度呼んでも増えない', async () => {
  const s = await openStorage(new IDBFactory());
  await s.save(ans('b|動', true, true, T(2))(ans('a|名', false, true, T(1))(book())));
  assert.deepEqual(await s.answers(), []);
  assert.equal(await s.syncAnswers(TODAY), 2);
  assert.equal(await s.syncAnswers(TODAY), 0);
  assert.deepEqual((await s.answers()).map((r) => r.answer), ['mis', 'ok']);
  s.close();
});

test('語の名前を変えても消しても、行は答えたときのまま残り、二重にならない', async () => {
  const s = await openStorage(new IDBFactory());
  await s.save(book());
  await s.update(TODAY, ans('a|名', true, true, T(1)));
  await s.update(TODAY, (b) => ({ ...moveKeys(b, [{ from: 'a|名', to: 'a2|名' }]), words: [{ en: 'a2', pos: '名', ja: 'あ' }, b.words[1]] }));
  assert.equal(await s.syncAnswers(TODAY), 0, '鍵が変わっても写し直さない');
  await s.update(TODAY, (b) => deleteWord(b, 'a2|名'));
  assert.deepEqual((await s.answers()).map((r) => r.key), ['a|名']);
  s.close();
});

test('古いバックアップで置き換えても、それまでの回答の行は残る', async () => {
  const s = await openStorage(new IDBFactory());
  await s.save(book());
  await s.update(TODAY, ans('a|名', true, true, T(1)));
  await s.restore(emptyBook());
  assert.equal((await s.answers()).length, 1);
  await s.syncAnswers(TODAY);
  assert.equal((await s.answers()).length, 1);
  s.close();
});

test('データベースの版は上げない(前の版のアプリに戻しても単語帳を開ける)', async () => {
  const f = new IDBFactory();
  const s = await openStorage(f, { name: 'x' });
  s.close();
  const v = await new Promise((res, rej) => { const q = f.open('x'); q.onsuccess = () => res(q.result.version); q.onerror = () => rej(q.error); });
  assert.equal(v, 1);
});
