// 定着度: 1 回の回答で語の定着度がどれだけ動いたかと、その要因(学習画面の判定の下に出す)。ブラウザの API に触れない(INV-6)。
// 定義・要因の条件・しきい値の正は Knowledge の Code/単語帳スコア出題/設計.md §12。規則は Docs/21_Quiz.md §9。
// 表示だけに使い、出題順(core/scoreOrder.js の優先度)には使わない。

import { SCORE_SCHEMES, DEFAULT_SCHEME, outcomeOf, stabilityOf } from './scoreOrder.js';

/** @typedef {import('./review.js').LogEntry} LogEntry */

const HOUR = 3600 * 1000;

/**
 * 定着度の設定(時間。GAP_SHORT と GAP_LONG は仮値)。
 * - H: 定着度 = e^(-H/Ŝ)
 * - GAP_SHORT: 前回からの時間がこれ未満の正解は「間隔不足」(1 回の学習の中での答え直しに当たる)
 * - GAP_LONG: これ以上あけた正解だけを「間隔十分」にする。GAP_SHORT 以上 GAP_LONG 未満には間隔の要因を付けない
 */
export const FIXATION = Object.freeze({ H: 24, GAP_SHORT: 2, GAP_LONG: 8 });

/** Ŝ は、解いている出題方式によらず既定の方式の設定で計算する(方式を切り替えただけで定着度が動かないように) */
const A = SCORE_SCHEMES[DEFAULT_SCHEME].a;

/**
 * 1 回の回答の要因を決める材料。
 * @typedef {object} CauseInput
 * @property {'ok' | 'mis' | 'no'} outcome
 * @property {boolean} first 初めての回答か
 * @property {number} run 同じ正誤が続いた回数(今回を含む)
 * @property {number | null} dt 前回の回答からの時間(時間)。初めての回答と、時刻の分からない回答では null
 * @property {number | null} before 回答の前の Ŝ(時間)
 */

/**
 * 要因。上から順に調べ、当てはまるものをすべて出す。
 * - dir: up = 上げた要因 / down = 下げた(伸びを抑えた)要因
 * - counted: 続いた回数を添えるか
 * @type {readonly Readonly<{ id: string, label: string, dir: 'up' | 'down', counted?: boolean, when: (c: CauseInput) => boolean }>[]}
 */
const CAUSES = Object.freeze([
  { id: 'first', label: '初回正解', dir: 'up', when: (c) => c.outcome === 'ok' && c.first },
  { id: 'okRun', label: '連続正解', dir: 'up', counted: true, when: (c) => c.outcome === 'ok' && c.run >= 2 },
  // 正解の更新は Ŝ ← max(2.5Ŝ, 1.5Δt)。間隔の項が勝ったときだけ「十分」とする。
  // 間違えた直後は Ŝ が 1〜2 時間で、数時間の間隔でも間隔の項が勝つので、GAP_LONG も要る
  { id: 'gapLong', label: '間隔十分', dir: 'up', when: (c) => c.outcome === 'ok' && c.dt !== null && c.before !== null && c.dt >= FIXATION.GAP_LONG && 1.5 * c.dt > 2.5 * c.before },
  { id: 'gapShort', label: '間隔不足', dir: 'down', when: (c) => c.outcome === 'ok' && c.dt !== null && c.dt < FIXATION.GAP_SHORT },
  { id: 'mis', label: '思い違い', dir: 'down', when: (c) => c.outcome === 'mis' },
  { id: 'no', label: 'わからない', dir: 'down', when: (c) => c.outcome === 'no' },
  { id: 'ngRun', label: '連続不正解', dir: 'down', counted: true, when: (c) => c.outcome !== 'ok' && c.run >= 2 },
]);

/**
 * 推定の安定度 Ŝ(時間)から定着度(0〜100 の整数)。回答が無ければ(Ŝ が null)0。
 * @param {number | null} S
 */
export function fixationOf(S) {
  return S === null ? 0 : Math.round(100 * Math.exp(-FIXATION.H / S));
}

/**
 * @typedef {object} FixationChange
 * @property {number} from 回答の前の定着度(0〜100 の整数)
 * @property {number} to 回答のあとの定着度
 * @property {{ id: string, label: string, dir: 'up' | 'down', count: number | null }[]} causes 要因。count は続いた回数(添えない要因は null)
 */

/**
 * 最後の回答で定着度がどう動いたか。回答が無ければ null。
 * @param {readonly LogEntry[]} entries 語の回答(古い順。最後が今回の回答。core/review.js の answerLog)
 * @returns {FixationChange | null}
 */
export function fixationChange(entries) {
  if (!entries.length) return null;
  const last = entries[entries.length - 1];
  const prev = entries.length > 1 ? entries[entries.length - 2] : null;
  const before = stabilityOf(entries.slice(0, -1), A);
  const outcome = outcomeOf(last);
  let run = 1;
  while (run < entries.length && entries[entries.length - 1 - run].hist === last.hist) run++;
  const dt = prev && prev.t !== null && last.t !== null ? (Date.parse(last.t) - Date.parse(prev.t)) / HOUR : null;
  const input = { outcome, first: !prev, run, dt, before };
  return {
    from: fixationOf(before),
    to: fixationOf(stabilityOf(entries, A)),
    causes: CAUSES.filter((c) => c.when(input)).map((c) => ({ id: c.id, label: c.label, dir: c.dir, count: c.counted ? run : null })),
  };
}
