// 画面が使う言語の設定(core/lang.js)。画面のどこからも、言語はここから引く(言語の ID を直書きしない。LC-2)。
// 言語は URL の ?lang= で選ぶ(学習ポータル 改善計画 項目37 第4b段。ハブのカードから言語ごとに開く)。
// 無い・知らない・画面で開けない(見本だけの)言語は既定の英語にする。最後に使った言語は覚えない。
// ?lang=all は混合の単語帳(画面で開ける言語の単語帳をまとめて出題するページ。Docs/26_Languages.md §5)。
// 混合のページでも LANG は既定の英語のままにし、語ごとの言語は ctx.langOf(w) で引く(app/dom.js の Ctx)。

import { DEFAULT_LANG, langOf, MIXED, MIXED_LANGS } from '../core/lang.js';

/** @typedef {import('../core/lang.js').LangSpec} LangSpec */
/** @typedef {import('./dom.js').TabId} TabId */

/**
 * URL の検索部分(location.search)から言語を選ぶ。
 * @param {string} search
 * @returns {Readonly<LangSpec>}
 */
export function pickLang(search) {
  const l = langOf(new URLSearchParams(search).get('lang'));
  return l && l.selectable ? l : DEFAULT_LANG;
}

/**
 * 混合の単語帳のページか(?lang=all。大文字・小文字は区別する。?lang=DE が英語になるのと同じ)。
 * @param {string} search
 */
export function isMixedPage(search) {
  return new URLSearchParams(search).get('lang') === MIXED.id;
}

/** タブの id(app/main.js の TABS と同じ並び) */
const TAB_IDS = /** @type {readonly TabId[]} */ (['study', 'list', 'add', 'stats', 'settings', 'qa', 'notice']);

/**
 * URL の &tab= から、開いたときのタブを選ぶ(言語の切り替えで今のタブを引き継ぐため)。知らない値と無いときは null。
 * @param {string} search
 * @returns {TabId | null}
 */
export function pickTab(search) {
  const t = new URLSearchParams(search).get('tab');
  return TAB_IDS.find((id) => id === t) ?? null;
}

/**
 * 言語の切り替えの行に並べるページ(混合 → 画面で開ける言語の宣言の順)。
 * @type {readonly { id: string, name: string }[]}
 */
export const PAGES = Object.freeze([{ id: MIXED.id, name: MIXED.name }, ...MIXED_LANGS.map((l) => ({ id: l.id, name: l.name }))]);

/**
 * ページを開く URL の検索部分。
 * @param {string} id ページの id(PAGES)
 * @param {TabId} [tab] 開いたときのタブ
 */
export function pageHref(id, tab) {
  return `?lang=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ''}`;
}

const SEARCH = typeof location === 'undefined' ? '' : location.search;

/** 混合の単語帳のページか */
export const IS_MIXED = isMixedPage(SEARCH);

/** 今開いている単語帳の言語(Node で読み込んだとき、location が無ければ既定)。混合のページでは既定の英語 */
export const LANG = IS_MIXED ? DEFAULT_LANG : pickLang(SEARCH);

/** 既定(英語)の単語帳か。見出しの言語名など、既定のときは授業版と同じ見た目にする所で使う。混合のページは既定ではない */
export const IS_DEFAULT = !IS_MIXED && LANG === DEFAULT_LANG;

/** 今のページの id と名前(言語の切り替えの行で、今のページに印を付ける) */
export const PAGE = IS_MIXED ? { id: MIXED.id, name: MIXED.name } : { id: LANG.id, name: LANG.name };

/** このページで開く単語帳の言語(混合なら画面で開ける言語すべて) */
export const BOOK_LANGS = IS_MIXED ? MIXED_LANGS : Object.freeze([LANG]);

/** 画面で開ける言語のうち、このページで開かないもの(今日の回答した語・回答数に合わせる。app/todayCount.js) */
export const OTHER_LANGS = Object.freeze(MIXED_LANGS.filter((l) => !BOOK_LANGS.includes(l)));

/** 画面で開ける言語すべての名前(宣言の順。今日の数が何の合計かを示す) */
export const ALL_LANG_NAMES = Object.freeze(MIXED_LANGS.map((l) => l.name));

/** 混合のページの設定だけを置くデータベースの名前 */
export const MIXED_DB_NAME = MIXED.dbName;

/** 開いたときのタブ(&tab=)。無ければ null */
export const START_TAB = pickTab(SEARCH);

export { langOf };
