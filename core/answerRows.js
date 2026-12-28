// 回答の記録(1 回答 1 行): 語・答えた日時・3 値の結果を、分析しやすい平らな形で持つ(新LP版だけ。T-5.20)。
// 語ごとの回答ログ(core/review.js の LogEntry)から作る。出題と画面の集計には使わない。ブラウザの API に触れない(INV-6)。
// 規則は Docs/22_Storage.md §4.1。

import { answerLog, csvCell } from './review.js';
import { outcomeOf } from './scoreOrder.js';

/** @typedef {import('./review.js').Records} Records */
/** @typedef {import('./review.js').LogEntry} LogEntry */

/**
 * 回答の記録の 1 行。足すだけで、あとから書き換えない(語を編集・削除しても、答えたときの鍵のまま残る)。
 * @typedef {object} AnswerRow
 * @property {string} t 答えた日時(ISO 8601 の UTC 表記)
 * @property {string} key 答えたときの語の鍵(見出し語|品詞。ドイツ語の名詞は |性 が付く)
 * @property {'ok' | 'mis' | 'no'} answer 3 値の結果: ok = 「わかる」で正解 / mis = 「わかる」で不正解(思い違い) / no = 「わからない」
 * @property {string} scheme 出題方式の版の名前(G-v2・mix など。回答ログを入れる前の回答は legacy)
 * @property {number | string | null} P 優先度か枠の名前(core/review.js の LogEntry)
 * @property {string} [from] 混合のページで答えたら all
 */

/**
 * 回答ログの 1 件から行を作る。日時の無い回答(ログを入れる前の古い回答)は、いつのものか分からないので null。
 * @param {string} key
 * @param {LogEntry} e
 * @returns {AnswerRow | null}
 */
export function answerRow(key, e) {
  if (e.t === null) return null;
  return { t: e.t, key, answer: outcomeOf(e), scheme: e.scheme, P: e.P, ...(e.from === undefined ? {} : { from: e.from }) };
}

/**
 * 単語帳の記録にある、日時の分かる回答すべての行(単語帳から消した語の分も含む)。日時の古い順。
 * @param {Records} records
 * @returns {AnswerRow[]}
 */
export function rowsOf(records) {
  /** @type {AnswerRow[]} */
  const out = [];
  for (const key of new Set([...Object.keys(records.hist), ...Object.keys(records.log ?? {})])) {
    for (const e of answerLog(records, key)) {
      const r = answerRow(key, e);
      if (r) out.push(r);
    }
  }
  return sortRows(out);
}

/**
 * まだ行の無い回答。日時で見分ける(語の鍵は、品詞を直すと変わるので使わない)。
 * @param {Records} records
 * @param {ReadonlySet<string>} known 行のある日時(同じ言語の単語帳の中)
 */
export function missingRows(records, known) {
  return rowsOf(records).filter((r) => !known.has(r.t));
}

/**
 * 変更で増えた回答の行。鍵の付け替え・削除では増えない。
 * @param {Records} before
 * @param {Records} after
 */
export function addedRows(before, after) {
  if (before === after) return [];
  return missingRows(after, new Set(rowsOf(before).map((r) => r.t)));
}

/**
 * 日時の古い順にした写し。
 * @template {{ t: string }} T
 * @param {readonly T[]} rows
 * @returns {T[]}
 */
export function sortRows(rows) {
  return rows.slice().sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
}

/** 回答の記録の CSV の列。date は端末の時刻での日付、at は UTC の日時 */
export const ANSWER_COLUMNS = Object.freeze(['lang', 'word', 'pos', 'date', 'answer', 'at', 'scheme', 'P', 'page', 'key']);

/**
 * 回答の記録の CSV(1 回答 1 行。改行は CRLF)。Excel 向けの BOM は、ファイルに書き出す画面側で付ける。
 * @param {readonly (AnswerRow & { lang: string })[]} rows lang は言語の ID(en・de)
 */
export function answersCsv(rows) {
  const lines = [ANSWER_COLUMNS.join(',')];
  for (const r of sortRows(rows)) {
    const [word, pos = ''] = r.key.split('|');
    lines.push([r.lang, word, pos, localDate(r.t), r.answer, r.t, r.scheme, r.P, r.from ?? r.lang, r.key].map(csvCell).join(','));
  }
  return lines.join('\r\n');
}

/**
 * 端末の時刻での日付(YYYY-MM-DD)。
 * @param {string} iso
 */
function localDate(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
