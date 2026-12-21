// 単語帳タブ: 一覧・絞り込み・印・編集・削除。削除と編集は直後に「元に戻す」で取り消せる。
// 混合の単語帳(?lang=all)では全言語の語に言語の印を付けて並べ、言語の名前でも絞り込める。編集と削除は出さず、
// その語の言語の単語帳を開くリンクを出す(語の読み手と編集欄が言語ごとに違うため。Docs/23_Screens.md §1)。印の付け外しはできる。

import { esc, actionOf } from '../dom.js';
import { wordFields, readWordFields, posLine, formsHtml, jaHtml, headHtml, bindTyping, stripeStyle } from '../wordForm.js';
import { keyOf, isPhrase, KIND_NAMES } from '../../core/word.js';
import { editWord, deleteWord } from '../../core/book.js';
import { filterWords } from '../../core/search.js';
import { LANG, BOOK_LANGS, pageHref } from '../lang.js';

/** @typedef {import('../dom.js').Ctx} Ctx */

/** 編集中の語の鍵(null なら編集していない) */
let editing = /** @type {string | null} */ (null);
let editError = '';
let query = '';

/** @param {Ctx} ctx */
export function render(ctx) {
  const { book } = ctx;
  if (editing !== null && !book.words.some((w) => keyOf(w) === editing)) editing = null;
  const nPhrase = book.words.filter(isPhrase).length;

  let h = '';
  if (editing !== null) {
    const w = /** @type {import('../../core/word.js').Word} */ (book.words.find((x) => keyOf(x) === editing));
    h += `<section class="panel" id="edit-panel"><h2>編集: ${headHtml(w)}</h2>
      <form id="edit-form" class="wordform">${wordFields(w, 'edit')}
        <div class="rowbtns"><button type="submit" class="primary">保存する</button><button type="button" data-action="cancel">やめる</button></div>
      </form><p class="msg err" role="status">${esc(editError)}</p></section>`;
  }
  if (!book.words.length) {
    h += `<p class="empty">単語帳はまだ空です。<button data-action="go-add">追加する</button></p>`;
    ctx.root.innerHTML = h;
    bind(ctx);
    return;
  }
  h += `<div class="toolrow"><input type="search" id="q" aria-label="絞り込み" placeholder="見出し語・意味・品詞${ctx.mixed ? '・言語' : ''}で絞り込む" value="${esc(query)}">
    <span class="meta">${KIND_NAMES.word} ${book.words.length - nPhrase} ／ ${KIND_NAMES.phrase} ${nPhrase}(計 ${book.words.length})</span></div>`;
  h += `<div id="words">${wordsHtml(ctx)}</div>`;
  ctx.root.innerHTML = h;
  bind(ctx);
}

/**
 * 混合の単語帳で、絞り込みの語のうち言語の名前(「ドイツ語」「独」)を言語の絞り込みとして分ける。
 * 残りは今までどおり filterWords に渡す。1 つの言語の単語帳では分けない。
 * @param {Ctx} ctx
 * @returns {{ rest: string, langs: Set<string> }}
 */
function splitLangQuery(ctx) {
  /** @type {Set<string>} */
  const langs = new Set();
  if (!ctx.mixed) return { rest: query, langs };
  const rest = query.split(/\s+/).filter((t) => {
    const l = BOOK_LANGS.find((x) => t === x.name || t === x.short);
    if (l) langs.add(l.id);
    return t && !l;
  }).join(' ');
  return { rest, langs };
}

/**
 * 絞り込んだ語の一覧。絞り込み欄の入力ではここだけを描き直す(欄を作り直すと日本語入力の変換が切れる)。
 * @param {Ctx} ctx
 * @returns {string}
 */
function wordsHtml(ctx) {
  const { book } = ctx;
  const q = splitLangQuery(ctx);
  const shown = filterWords(book.words, q.rest).filter((w) => !q.langs.size || q.langs.has(ctx.langOf(w).id));
  const star = new Set(book.starred);
  let h = '<ul class="words">';
  for (const w of shown) {
    const k = keyOf(w);
    const lang = ctx.langOf(w);
    const sub = [w.exJa, w.note].filter(Boolean).map(esc).join(' ／ ');
    const meta = [`追加 ${esc(book.added[k] ?? '')}`, ...(w.tags ?? []).map(esc)].join(' ・ ');
    h += `<li class="word striped"${stripeStyle(w, '180deg')} data-key="${esc(k)}">
      <button class="star${star.has(k) ? ' on' : ''}" data-action="star" aria-pressed="${star.has(k)}" aria-label="印">★</button>
      <div class="body">
        <div>${ctx.mixed ? `<span class="langmark" title="${esc(lang.name)}">${esc(lang.short)}</span>` : ''}<span class="en${isPhrase(w) ? ' ph' : ''}" lang="${lang.htmlLang}">${headHtml(w)}</span> <span class="meta">${posLine(w)}</span></div>
        ${formsHtml(w, lang)}<div class="ja">${jaHtml(w.ja)}</div>
        ${w.ex ? `<div class="ex" lang="${lang.htmlLang}">${esc(w.ex)}</div>` : ''}${sub ? `<div class="ex">${sub}</div>` : ''}
        <div class="meta">${meta}</div>
      </div>
      ${ctx.mixed
    ? `<div class="ops"><a class="linkbtn" href="${pageHref(lang.id, 'list')}">${esc(lang.name)}で編集</a></div>`
    : '<div class="ops"><button data-action="edit">編集</button><button data-action="delete">削除</button></div>'}
    </li>`;
  }
  h += '</ul>';
  if (!shown.length) h += '<p class="empty">絞り込みに当たる語がありません。</p>';
  return h;
}

/** @param {Ctx} ctx */
function bind(ctx) {
  bindTyping(ctx.root);
  const search = /** @type {HTMLInputElement | null} */ (ctx.root.querySelector('#q'));
  const list = /** @type {HTMLElement | null} */ (ctx.root.querySelector('#words'));
  if (search && list) {
    const apply = () => {
      query = search.value;
      list.innerHTML = wordsHtml(ctx);
    };
    // 変換中(未確定)の文字では絞り込まず、確定したときに絞り込む。確定後の input と compositionend の
    // どちらが後に来るかはブラウザで違うので、両方で拾う
    search.oninput = (e) => { if (!(/** @type {InputEvent} */ (e).isComposing)) apply(); };
    search.addEventListener('compositionend', apply);
  }
  const form = /** @type {HTMLFormElement | null} */ (ctx.root.querySelector('#edit-form'));
  if (form && editing !== null) {
    const key = editing;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const input = readWordFields(form);
      await ctx.commit((book) => {
        const r = editWord(book, key, input, LANG);
        if (!r.ok) {
          editError = r.error;
          return null;
        }
        editing = null;
        editError = '';
        const en = r.book.words.find((w) => keyOf(w) === r.key)?.en;
        return { book: r.book, undoLabel: `「${en}」を保存しました` + (r.warnings.length ? '(' + r.warnings.join(' / ') + ')' : '') };
      });
    };
    form.querySelector('input[name="en"]')?.scrollIntoView({ block: 'center' });
  }
  ctx.root.onclick = async (e) => {
    const el = actionOf(e);
    if (!el) return;
    const act = el.dataset.action;
    const key = /** @type {HTMLElement | null} */ (el.closest('[data-key]'))?.dataset.key;
    if (act === 'go-add') ctx.go('add');
    else if (act === 'cancel') {
      editing = null;
      editError = '';
      ctx.rerender();
    } else if (act === 'edit' && key && !ctx.mixed) {
      editing = key;
      editError = '';
      ctx.rerender();
    } else if (act === 'star' && key) {
      await ctx.toggleStar(key);
    } else if (act === 'delete' && key && !ctx.mixed) {
      const en = ctx.book.words.find((w) => keyOf(w) === key)?.en ?? key;
      if (editing === key) editing = null;
      await ctx.commit((book) => ({ book: deleteWord(book, key), undoLabel: `「${en}」を削除しました` }));
    }
  };
}
