// 定着度と、動いた要因(Docs/21_Quiz.md §9)。定義の正は Knowledge の Code/単語帳スコア出題/設計.md §12。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXATION, fixationOf, fixationChange } from '../../core/fixation.js';

/** @typedef {import('../../core/review.js').LogEntry} LogEntry */

const T0 = Date.parse('2026-12-01T00:00:00.000Z');

/**
 * 回答の並び。at は最初の回答からの時間(時間)。null は時刻の分からない回答。
 * @param {['ok' | 'mis' | 'no', number | null, string?][]} list
 * @returns {LogEntry[]}
 */
const log = (list) => list.map(([o, at, scheme]) => ({
  t: at === null ? null : new Date(T0 + at * 3600_000).toISOString(), self: o === 'no' ? 0 : 1, hist: o === 'ok' ? 1 : 0, scheme: scheme ?? 'G-v2', P: null,
}));
/** @param {['ok' | 'mis' | 'no', number | null, string?][]} list */
const change = (list) => {
  const c = fixationChange(log(list));
  assert.ok(c);
  return { move: [c.from, c.to], causes: c.causes.map((x) => (x.count === null ? x.label : `${x.label}${x.count}`)) };
};

test('定着度は e^(-24/Ŝ) を 0〜100 の整数にしたもの。回答が無ければ 0', () => {
  assert.equal(FIXATION.H, 24);
  assert.equal(fixationOf(null), 0);
  assert.equal(fixationOf(2), 0);
  assert.equal(fixationOf(24), 37);
  assert.equal(fixationOf(240), 90);
  assert.equal(fixationOf(1e9), 100);
  assert.equal(fixationChange([]), null);
});

test('回答の並びごとの増減と要因(設計書 §12.4 の値)', () => {
  // 正解が続く語。時刻の無い回答には間隔の要因が付かない
  assert.deepEqual(change([['ok', null]]), { move: [0, 90], causes: ['初回正解'] });
  assert.deepEqual(change([['ok', null], ['ok', 0]]), { move: [90, 96], causes: ['連続正解2'] });
  assert.deepEqual(change([['ok', null], ['ok', 0], ['ok', 1370]]), { move: [96, 99], causes: ['連続正解3', '間隔十分'] });
  // 定着してから外した語
  assert.deepEqual(change([['ok', null], ['ok', 0], ['mis', 1370]]), { move: [96, 0], causes: ['思い違い'] });
  // わからない → 約 36 時間後に正解 → 約 60 時間後に正解(2.5Ŝ のほうが大きいので「間隔十分」は付かない)
  assert.deepEqual(change([['no', 0]]), { move: [0, 0], causes: ['わからない'] });
  assert.deepEqual(change([['no', 0], ['ok', 35.9]]), { move: [0, 64], causes: ['間隔十分'] });
  assert.deepEqual(change([['no', 0], ['ok', 35.9], ['ok', 96.1]]), { move: [64, 84], causes: ['連続正解2'] });
  // 間違いが続く(思い違いと不知は、どちらも不正解として数える)
  assert.deepEqual(change([['no', 0], ['mis', 20]]), { move: [0, 0], causes: ['思い違い', '連続不正解2'] });
});

test('間隔の要因: 2 時間未満は不足、8 時間以上は十分、あいだには付けない', () => {
  const at = (/** @type {number} */ h) => change([['no', 0], ['ok', h]]).causes;
  assert.deepEqual(at(0.5), ['間隔不足']);
  assert.deepEqual(at(1.99), ['間隔不足']);
  assert.deepEqual(at(2), []);
  assert.deepEqual(at(7.99), []);
  assert.deepEqual(at(8), ['間隔十分']);
  // 不正解には、間隔の要因を付けない
  assert.deepEqual(change([['ok', 0], ['mis', 0.5]]).causes, ['思い違い']);
  assert.deepEqual(change([['ok', 0], ['no', 500]]).causes, ['わからない']);
});

test('定着度は、どの方式で解いた回答でも既定の方式の設定で計算する', () => {
  assert.deepEqual(change([['ok', 0, 'E-v1']]), change([['ok', 0, 'G-v2']]));
  assert.deepEqual(change([['ok', 0, 'mix']]).move, [0, 90]);
});

test('要因の向き: 上げた要因は up、下げた(伸びを抑えた)要因は down', () => {
  const dirs = (/** @type {LogEntry[]} */ l) => fixationChange(l)?.causes.map((c) => c.dir);
  assert.deepEqual(dirs(log([['no', 0], ['ok', 1], ['ok', 2]])), ['up', 'down']);
  assert.deepEqual(dirs(log([['no', 0], ['no', 9]])), ['down', 'down']);
});
