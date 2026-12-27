// 1 日に答えた量: 「回答した語」(同じ語は何度答えても 1 語)と「回答数」(答えるたびに 1 回)。
// ブラウザの API に触れない(INV-6)。規則は Docs/21_Quiz.md §6。

import { answerLog } from './review.js';

/** @typedef {import('./review.js').Records} Records */

/**
 * @typedef {object} DayCount
 * @property {number} words 回答した語(異なり語数)
 * @property {number} answers 回答数(延べの回数)
 */

/**
 * from 以上 to 未満の時刻に答えた量。言語ごとの記録を合わせて数える(同じ綴りでも言語が違えば別の語)。
 * 単語帳から消した語の記録も数える(消しても、答えたことは変わらない)。日時の無い回答は、いつのものか分からないので数えない。
 * @param {readonly Records[]} books 言語ごとの記録(混合の形なら 1 つ)
 * @param {{ from: number, to: number }} range 1 日の始まりと次の日の始まり(エポックミリ秒)
 * @returns {DayCount}
 */
export function dayCount(books, { from, to }) {
  let words = 0;
  let answers = 0;
  for (const records of books) {
    for (const key of new Set([...Object.keys(records.hist), ...Object.keys(records.log ?? {})])) {
      let n = 0;
      for (const { t } of answerLog(records, key)) {
        const at = t === null ? NaN : Date.parse(t);
        if (at >= from && at < to) n++;
      }
      if (n) words++;
      answers += n;
    }
  }
  return { words, answers };
}
