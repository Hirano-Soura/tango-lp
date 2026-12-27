// 今日の「回答した語」と「回答数」(数え方は core/todayCount.js)。どのページでも、画面で開ける言語すべての合計を出す。
// 開いていない言語の単語帳は、記録を読むだけで書かない。表示の場所は Docs/23_Screens.md §1。

import { openStorage } from './storage.js';
import { esc } from './dom.js';

/** 画面に出す用語。回答した語 = 異なり語数、回答数 = 延べの回数 */
const WORDS = '回答した語';
const ANSWERS = '回答数';

/** @typedef {import('../core/review.js').Records} Records */
/** @typedef {import('../core/lang.js').LangSpec} LangSpec */
/** @typedef {import('../core/todayCount.js').DayCount} DayCount */

/**
 * 今日答えた量と、その範囲。
 * @typedef {DayCount & { scope: string, unread: readonly string[] }} TodayCount
 *   scope は数えた言語(「英語とドイツ語」)、unread は単語帳が読めず、数に入っていない言語の名前
 */

/**
 * 「回答した語」と「回答数」の 2 つの箱(記録タブと学習の開始画面。用語はここだけに書く)。
 * @param {TodayCount} t
 */
export function countBoxes({ words, answers }) {
  return `<div class="sumbox"><b>${words}</b><span>${WORDS}</span></div><div class="sumbox"><b>${answers}</b><span>${ANSWERS}</span></div>`;
}

/**
 * 見出しの下の行の中身(「今日 回答した語 24 語 回答数 41 回」)。
 * @param {TodayCount} t
 */
export function countRow({ words, answers }) {
  return `<span>今日</span><span>${WORDS} <b>${words}</b> 語</span><span>${ANSWERS} <b>${answers}</b> 回</span>`;
}

/**
 * 単語帳が読めず数に入っていない言語の知らせ(無ければ空)。
 * @param {TodayCount} t
 */
export function unreadNote({ unread }) {
  return unread.length ? `<b class="ng">${esc(unread.join('と'))}の単語帳が読めないので、その分は入っていません。</b>` : '';
}

/**
 * 端末の時刻での 1 日の範囲。夏時間のある地域では 24 時間と限らないので、次の日の 0 時を暦から求める。
 * @param {Date} [d]
 */
export function dayRange(d = new Date()) {
  const [y, m, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  return { from: new Date(y, m, day).getTime(), to: new Date(y, m, day + 1).getTime() };
}

/**
 * 言語の単語帳から記録だけを読む。読めない言語があっても、開いているページは止めない(名前を unread に返し、画面が知らせる)。
 * @param {IDBFactory} factory
 * @param {readonly Readonly<LangSpec>[]} langs
 * @param {string} today
 * @returns {Promise<{ records: Records[], unread: string[] }>}
 */
export async function readRecords(factory, langs, today) {
  /** @type {Records[]} */
  const records = [];
  /** @type {string[]} */
  const unread = [];
  await Promise.all(langs.map(async (lang) => {
    try {
      const s = await openStorage(factory, { lang });
      try {
        records.push((await s.load(today)).book.records);
      } finally {
        s.close();
      }
    } catch {
      unread.push(lang.name);
    }
  }));
  return { records, unread };
}
