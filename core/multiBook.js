// 混合の単語帳(URL の ?lang=all): 言語ごとの単語帳をまとめた読み取り用の形。ブラウザの API に触れない(INV-6)。
// 規則は Docs/26_Languages.md §5。混合の形は保存しない(core/backup.js の toBackup が止める)。
// 答えた記録・印は、origin で元の言語と鍵に戻し、その言語の単語帳に書く(app/main.js)。

import { keyOf, NS } from './word.js';

/** @typedef {import('./word.js').Word} Word */
/** @typedef {import('./book.js').Book} Book */
/** @typedef {import('./lang.js').LangSpec} LangSpec */
/** @typedef {import('./review.js').Records} Records */

/**
 * @typedef {object} LangPart
 * @property {Readonly<LangSpec>} lang
 * @property {Book} book
 */

/**
 * 名前空間の付いた鍵(混合の形の鍵)から引く、元の言語と、その言語の単語帳での鍵。
 * @typedef {object} Origin
 * @property {Readonly<LangSpec>} lang
 * @property {string} key
 */

/**
 * @typedef {object} Merged
 * @property {Book} book 混合の形。語は言語の印(NS)を付けた写しで、鍵はすべて「言語:元の鍵」
 * @property {ReadonlyMap<string, Origin>} origin 名前空間の付いた鍵 → 元の言語と鍵(単語帳の語の分)
 */

/**
 * 言語の ID を前に付けた鍵(core/word.js の keyOf が、印の付いた語に付ける形と同じ)。
 * @param {string} id
 * @param {string} key
 */
function ns(id, key) {
  return id + ':' + key;
}

/**
 * 鍵で引く表の鍵に言語を付ける。
 * @template T
 * @param {string} id
 * @param {Readonly<Record<string, T>> | undefined} m
 * @returns {Record<string, T>}
 */
function prefixed(id, m) {
  /** @type {Record<string, T>} */
  const out = {};
  for (const [k, v] of Object.entries(m ?? {})) out[ns(id, k)] = v;
  return out;
}

/**
 * 言語ごとの単語帳をまとめる。語は渡した順(言語の順 → 各単語帳の並び)に並べる。渡した単語帳は変えない。
 * 単語帳から消した語の記録(records にだけある鍵)も、鍵に言語を付けて持つ(スコア出題の前の学習日の数え方が、その言語の単語帳と同じになるように)。
 * @param {readonly LangPart[]} parts
 * @returns {Merged}
 */
export function mergeBooks(parts) {
  /** @type {Word[]} */
  const words = [];
  /** @type {Map<string, Origin>} */
  const origin = new Map();
  /** @type {Book} */
  const book = { words, added: {}, records: { hist: {}, self: {}, last: {}, log: {} }, starred: [] };
  for (const { lang, book: b } of parts) {
    for (const w of b.words) {
      const key = keyOf(w);
      // 写しに印を付ける(元の語には付けない。元の語は保存する単語帳の語のまま)
      const copy = /** @type {Word} */ ({ ...w, [NS]: lang.id });
      words.push(copy);
      origin.set(keyOf(copy), { lang, key });
    }
    Object.assign(book.added, prefixed(lang.id, b.added));
    Object.assign(book.records.hist, prefixed(lang.id, b.records.hist));
    Object.assign(book.records.self, prefixed(lang.id, b.records.self));
    Object.assign(/** @type {Record<string, string>} */ (book.records.last), prefixed(lang.id, b.records.last));
    Object.assign(/** @type {Record<string, unknown>} */ (book.records.log), prefixed(lang.id, b.records.log));
    book.starred.push(...b.starred.map((k) => ns(lang.id, k)));
  }
  return { book, origin };
}
