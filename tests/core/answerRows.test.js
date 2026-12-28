// 回答の記録(1 回答 1 行。T-5.20)。規則は Docs/22_Storage.md §4.1。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerRow, rowsOf, answersCsv, ANSWER_COLUMNS } from '../../core/answerRows.js';
import { emptyRecords, recordAnswer } from '../../core/review.js';

const T = (/** @type {number} */ h) => new Date(Date.UTC(2026, 11, 20, h)).toISOString();

test('3 値: わかる・正解 = ok、わかる・不正解 = mis、わからない = no', () => {
  const e = { t: T(1), scheme: 'G-v3', P: 'wrong' };
  assert.deepEqual(answerRow('a|名', { ...e, self: 1, hist: 1 }), { t: T(1), key: 'a|名', answer: 'ok', scheme: 'G-v3', P: 'wrong' });
  assert.equal(answerRow('a|名', { ...e, self: 1, hist: 0 })?.answer, 'mis');
  assert.equal(answerRow('a|名', { ...e, self: 0, hist: 0 })?.answer, 'no');
  assert.equal(answerRow('a|名', { ...e, self: 1, hist: 1, from: 'all' })?.from, 'all');
  assert.equal(answerRow('a|名', { ...e, t: null, self: 1, hist: 1 }), null);
});

test('rowsOf: 日時の分かる回答だけを古い順に並べる。ログの無い語は最後の回答だけが入る', () => {
  let r = emptyRecords();
  r = recordAnswer(r, 'b|動', true, true, T(5), { scheme: 'G-v2', P: 2.5 });
  r = recordAnswer(r, 'a|名', false, false, T(3), { scheme: 'mix', P: null });
  r = recordAnswer(r, 'b|動', false, true, T(9), { scheme: 'G-v2', P: 'week' });
  // ログを入れる前の記録: 2 回答のうち、日時があるのは最後だけ
  r = { ...r, hist: { ...r.hist, 'old|形': [1, 0] }, self: { ...r.self, 'old|形': [1, 0] }, last: { ...r.last, 'old|形': T(1) } };
  assert.deepEqual(rowsOf(r).map((x) => [x.key, x.answer, x.scheme]), [
    ['old|形', 'no', 'legacy'], ['a|名', 'no', 'mix'], ['b|動', 'ok', 'G-v2'], ['b|動', 'mis', 'G-v2'],
  ]);
});

test('CSV: 1 回答 1 行。日付は端末の時刻、区切りを含む語は引用符で囲む', () => {
  const at = new Date(2026, 11, 28, 0, 30).toISOString(); // 端末の時刻の 0 時半(UTC では前の日になりうる)
  const csv = answersCsv([
    { lang: 'de', t: at, key: 'Rute|名|f', answer: 'no', scheme: 'G-v3', P: 'wrong', from: 'all' },
    { lang: 'en', t: '2026-01-01T00:00:00.000Z', key: 'by and large, so|句', answer: 'ok', scheme: 'G-v2', P: 2.5 },
  ]).split('\r\n');
  assert.equal(csv[0], ANSWER_COLUMNS.join(','));
  assert.equal(csv.length, 3);
  assert.match(csv[1], /^en,"by and large, so",句,2026-01-01,ok,2026-01-01T00:00:00\.000Z,G-v2,2\.5,en,/);
  assert.equal(csv[2], `de,Rute,名,2026-12-28,no,${at},G-v3,wrong,all,Rute|名|f`);
});
