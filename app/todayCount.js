// 今日の「回答した語」と「回答数」(数え方は core/todayCount.js)。どのページでも、画面で開ける言語すべての合計を出す。
// 開いていない言語の単語帳は、記録を読むだけで書かない。表示の場所は Docs/23_Screens.md §1。

import { openStorage } from './storage.js';

/** @typedef {import('../core/review.js').Records} Records */
/** @typedef {import('../core/lang.js').LangSpec} LangSpec */
/** @typedef {import('../core/todayCount.js').DayCount} DayCount */

/**
 * 今日答えた量と、その範囲。
 * @typedef {DayCount & { scope: string, unread: readonly string[] }} TodayCount
 *   scope は数えた言語(「英語とドイツ語」)、unread は単語帳が読めず、数に入っていない言語の名前
 */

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
