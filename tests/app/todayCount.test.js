// 今日の回答した語・回答数の、画面の外側(app/todayCount.js): 1 日の範囲と、開いていない言語の記録の読み取り。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { openStorage } from '../../app/storage.js';
import { dayRange, readRecords } from '../../app/todayCount.js';
import { BOOK_LANGS, OTHER_LANGS } from '../../app/lang.js';
import { LANGS, MIXED_LANGS } from '../../core/lang.js';
import { recordAnswer, emptyRecords } from '../../core/review.js';

const TODAY = '2026-12-28';

test('1 日の範囲は端末の時刻の 0 時から次の日の 0 時まで。月と年をまたいでも暦どおり', () => {
  const { from, to } = dayRange(new Date(2026, 11, 31, 23, 59, 59));
  assert.equal(from, new Date(2026, 11, 31, 0, 0, 0).getTime());
  assert.equal(to, new Date(2027, 0, 1, 0, 0, 0).getTime());
  assert.deepEqual(dayRange(new Date(2026, 11, 31, 0, 0, 0)), { from, to });
});

test('ページの言語とほかの言語を合わせると、画面で開ける言語が 1 回ずつ出る', () => {
  assert.deepEqual([...BOOK_LANGS, ...OTHER_LANGS].map((l) => l.id).sort(), MIXED_LANGS.map((l) => l.id).sort());
});

test('ほかの言語の記録を読む。読んでも単語帳は変えない。空の単語帳は空の記録になる', async () => {
  const factory = new IDBFactory();
  const book = {
    words: [{ en: 'also', pos: '副', ja: 'だから' }], added: { 'also|副': TODAY }, starred: [],
    records: recordAnswer(emptyRecords(), 'also|副', true, true, '2026-12-28T01:00:00.000Z'),
  };
  const s = await openStorage(factory, { lang: LANGS.de });
  await s.save(book);
  const got = await readRecords(factory, [LANGS.de], TODAY);
  assert.deepEqual(got.unread, []);
  assert.deepEqual(got.records.map((r) => r.log), [book.records.log]);
  assert.deepEqual((await s.load(TODAY)).book, book);
  s.close();
  const empty = await readRecords(new IDBFactory(), [LANGS.de], TODAY);
  assert.deepEqual([empty.unread, empty.records.map((r) => r.hist)], [[], [{}]]);
});

test('読めない言語があっても投げず、名前を返す。読めた言語の記録は返す', async () => {
  const factory = new IDBFactory();
  // 英語の名前のデータベースにドイツ語の単語帳を置くと、英語としては読めない
  const s = await openStorage(factory, { name: LANGS.en.dbName, lang: LANGS.de });
  await s.save({ words: [{ en: 'Hund', pos: '名', gender: 'm', ja: '犬' }], added: { 'Hund|名|m': TODAY }, records: emptyRecords(), starred: [] });
  s.close();
  const got = await readRecords(factory, [LANGS.en, LANGS.de], TODAY);
  assert.deepEqual(got.unread, ['英語']);
  assert.equal(got.records.length, 1);
});
