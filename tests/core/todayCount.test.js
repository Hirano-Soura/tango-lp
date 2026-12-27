// 1 日に答えた量(core/todayCount.js)。規則は Docs/21_Quiz.md §6。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayCount } from '../../core/todayCount.js';
import { recordAnswer, emptyRecords, stage1Record } from '../../core/review.js';
import { deleteWord, editWord } from '../../core/book.js';

const RANGE = { from: Date.parse('2026-12-28T00:00:00+09:00'), to: Date.parse('2026-12-29T00:00:00+09:00') };
/** @param {string} hm 日本時間の時刻 @param {string} [day] */
const at = (hm, day = '2026-12-28') => new Date(`${day}T${hm}:00+09:00`).toISOString();

/** @param {[string, string][]} list [鍵, 日時] の順に答えた記録 */
const answered = (list) => list.reduce((r, [k, t]) => recordAnswer(r, k, true, true, t, { scheme: 'G-v2', P: 1 }), emptyRecords());

test('同じ語に何度答えても回答した語は 1 語で、回答数は答えた回数になる', () => {
  const r = answered([['a|名', at('09:00')], ['b|名', at('09:01')], ['a|名', at('09:02')], ['a|名', at('21:00')]]);
  assert.deepEqual(dayCount([r], RANGE), { words: 2, answers: 4 });
  assert.deepEqual(dayCount([emptyRecords()], RANGE), { words: 0, answers: 0 });
  assert.deepEqual(dayCount([], RANGE), { words: 0, answers: 0 });
});

test('その日の 0 時から次の日の 0 時の直前まで。前の日と次の日の回答は、同じ語でも数えない', () => {
  const r = answered([['a|名', at('23:59', '2026-12-27')], ['a|名', at('00:00')], ['b|名', at('23:59')], ['b|名', at('00:00', '2026-12-29')], ['c|名', at('12:00', '2026-12-27')]]);
  assert.deepEqual(dayCount([r], RANGE), { words: 2, answers: 2 });
});

test('「わからない」と不正解も 1 回に数える', () => {
  const s = /** @type {{ ok: boolean, self: boolean }} */ (stage1Record(false));
  const r = recordAnswer(emptyRecords(), 'a|名', s.ok, s.self, at('09:00'));
  assert.deepEqual(dayCount([recordAnswer(r, 'b|名', false, true, at('09:01'))], RANGE), { words: 2, answers: 2 });
});

test('回答は直近 10 件で切らない(hist は 10 件で切れる)', () => {
  const r = answered(Array.from({ length: 13 }, (_, i) => /** @type {[string, string]} */ (['a|名', at(`10:${String(i).padStart(2, '0')}`)])));
  assert.equal(r.hist['a|名'].length, 10);
  assert.deepEqual(dayCount([r], RANGE), { words: 1, answers: 13 });
});

test('言語ごとの記録を合わせる。同じ鍵でも言語が違えば別の語', () => {
  const en = answered([['also|副', at('09:00')], ['hand|名', at('09:01')]]);
  const de = answered([['also|副', at('10:00')], ['also|副', at('10:01')]]);
  assert.deepEqual(dayCount([en, de], RANGE), { words: 3, answers: 4 });
});

test('回答ログの無い記録は、最後の回答の日時だけを使う。日時の無い回答は数えない', () => {
  const r = { hist: { 'a|名': [1, 0, 1], 'b|名': [1], 'c|名': [1] }, self: { 'a|名': [1, 0, 1], 'b|名': [1], 'c|名': [1] }, last: { 'a|名': at('08:00'), 'c|名': at('08:00', '2026-12-27') } };
  assert.deepEqual(dayCount([r], RANGE), { words: 1, answers: 1 });
});

test('答えたあとで単語帳から消した語も数え、見出し語を直した語は 1 語のまま', () => {
  const book = {
    words: [{ en: 'a', pos: '名', ja: 'あ' }, { en: 'b', pos: '名', ja: 'い' }], added: { 'a|名': '2026-12-20', 'b|名': '2026-12-20' }, starred: [],
    records: answered([['a|名', at('09:00')], ['b|名', at('09:01')], ['b|名', at('09:02')]]),
  };
  assert.deepEqual(dayCount([deleteWord(book, 'b|名').records], RANGE), { words: 2, answers: 3 });
  const edited = editWord(book, 'b|名', { en: 'bb', pos: '名', ja: 'い' });
  if (!edited.ok) throw new Error(edited.error);
  assert.ok('bb|名' in edited.book.records.hist);
  assert.deepEqual(dayCount([edited.book.records], RANGE), { words: 2, answers: 3 });
});
