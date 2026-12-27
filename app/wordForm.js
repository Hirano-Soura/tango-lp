// 1 語の入力欄(追加と編集で共用)と、語の見出しの表示。
// 言語に固有の欄(英語の自他・ドイツ語の性と格支配と変化)は、言語の設定(app/lang.js の LANG)が宣言したものだけを出す。

import { esc, field, splitTags } from './dom.js';
import { isPhrase, TRANS_VALUES, TRANS_LABEL, KIND_NAMES, posColorParts, posColorKeys } from '../core/word.js';
import { GENDER_VALUES, CASE_VALUES, ARTICLE, formsText, articleOf } from '../core/inflection.js';
import { markedFormParts } from '../core/irregular.js';
import { LANG } from './lang.js';

/** @typedef {import('../core/word.js').Word} Word */
/** @typedef {import('../core/book.js').WordInput} WordInput */

/** 品詞の入力候補(自由に書いてもよい。取り込みと同じ規則で正規化する) */
const POS_HINTS = ['名', '動', '形', '副', '前', '接', '代', '動/名', '動詞句', '前置詞句', '名詞句'];

/** 自他の選択肢の表示(値は trans の値のまま) */
const TRANS_OPTION = /** @type {Record<string, string>} */ ({ vt: '他動詞(vt)', vi: '自動詞(vi)', 'vt/vi': '両用(vt/vi)' });

/** 性の選択肢の表示(値は gender の値のまま) */
const GENDER_OPTION = /** @type {Record<string, string>} */ ({ pl: 'die(複数形のみ)' });

/** 言語が宣言した項目か */
const has = (/** @type {string} */ k) => LANG.fields.includes(k);
/** 言語の簡易形式に「変化」の列があるか(ドイツ語) */
const hasForms = LANG.columns.some((c) => c.field === 'forms');

/**
 * 入力欄の HTML。name 属性は WordInput の項目名と同じ。ラベルは for で結ぶ
 * (textarea をラベルで囲むと、入力中の文までラベルの名前に含まれてしまう)。
 * @param {Partial<Word>} [w] 編集なら今の値
 * @param {string} [prefix] id の頭(1 つの画面に入力欄を 2 組置くときに分ける)
 * @returns {string}
 */
export function wordFields(w = {}, prefix = 'w') {
  const v = (/** @type {keyof Word} */ k) => esc(w[k] ?? '');
  const id = (/** @type {string} */ name) => `${prefix}-${name}`;
  const lab = (/** @type {string} */ name, /** @type {string} */ text) => `<label for="${id(name)}">${text}</label>`;
  /**
   * @param {string} name
   * @param {string} cur
   * @param {readonly string[]} values
   * @param {(v: string) => string} show
   */
  const select = (name, cur, values, show) => `<select id="${id(name)}" name="${name}">
        ${['', ...values].map((t) => `<option value="${t}"${cur === t ? ' selected' : ''}>${t ? esc(show(t)) : '—'}</option>`).join('')}
      </select>`;
  const typing = LANG.typing ? ' data-typing' : '';
  // 品詞の横に置く選択(英語は自他、ドイツ語は性)
  const side = has('trans')
    ? `<div class="f">${lab('trans', '自他')}${select('trans', w.trans ?? '', TRANS_VALUES, (t) => TRANS_OPTION[t])}</div>`
    : has('gender')
      ? `<div class="f">${lab('gender', '性')}${select('gender', w.gender ?? '', GENDER_VALUES, (g) => GENDER_OPTION[g] ?? ARTICLE[g])}</div>`
      : '';
  const hints = [
    has('trans') ? '動詞は「自他」を選びます。品詞に「動(他)」「動(自)」「動(自他)」と書いても同じです。' : '',
    has('gender') ? '名詞は「性」を選びます(見出し語に冠詞は付けません)。' : '',
  ].filter(Boolean).join('');
  const inflection = hasForms || has('case') ? `
    <div class="two">
      ${hasForms ? `<div class="f">${lab('forms', '変化')}<input id="${id('forms')}" name="forms" autocomplete="off" autocapitalize="off" spellcheck="false" lang="${LANG.htmlLang}"${typing} value="${esc(formsText(w))}" placeholder="Hunde / fährt, fuhr, ist gefahren"></div>` : ''}
      ${has('case') ? `<div class="f">${lab('case', '格支配')}${select('case', w.case ?? '', CASE_VALUES, (c) => c)}</div>` : ''}
    </div>
    <p class="hint">変化は、名詞なら複数形(無ければ「-」)、動詞なら「3人称単数現在, 過去基本形, 完了の助動詞 過去分詞」、形容詞なら「比較級, 最上級」で書きます。格支配は動詞の目的語の格です。</p>` : '';
  return `
    <div class="f">${lab('en', `見出し語(${LANG.name})`)}<input id="${id('en')}" name="en" required autocomplete="off" autocapitalize="off" spellcheck="false"${typing} value="${v('en')}"></div>
    <div class="two">
      <div class="f">${lab('pos', '品詞')}<input id="${id('pos')}" name="pos" list="pos-hints" autocomplete="off" value="${v('pos')}" placeholder="名 / 動 / 形 …"></div>
      ${side}
    </div>
    ${hints ? `<p class="hint">${hints}</p>` : ''}${inflection}
    <datalist id="pos-hints">${POS_HINTS.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
    <div class="f">${lab('ja', '意味')}<input id="${id('ja')}" name="ja" autocomplete="off" value="${v('ja')}"></div>
    <div class="f">${lab('ex', '例文')}<textarea id="${id('ex')}" name="ex" rows="2" lang="${LANG.htmlLang}"${typing}>${v('ex')}</textarea></div>
    <div class="f">${lab('exJa', '例文の和訳')}<textarea id="${id('exJa')}" name="exJa" rows="2">${v('exJa')}</textarea></div>
    <p class="hint">例文を消すと、和訳と例文の出どころも消えます。</p>
    <div class="f">${lab('note', '補足')}<input id="${id('note')}" name="note" autocomplete="off"${typing} value="${v('note')}"></div>
    <div class="f">${lab('tags', 'タグ(読点・カンマ区切り)')}<input id="${id('tags')}" name="tags" autocomplete="off" value="${esc((w.tags ?? []).join('、'))}"></div>
    ${typingButtons()}`;
}

/**
 * 入力欄から 1 語を読む。正規化(品詞の別名・性の書き方・変化の分け方など)は core 側で行う。
 * 言語が持たない欄は画面に無いので空文字になり、core が「項目が無い」として扱う。
 * @param {HTMLFormElement} form
 * @returns {WordInput}
 */
export function readWordFields(form) {
  return {
    en: field(form, 'en'),
    pos: field(form, 'pos'),
    trans: field(form, 'trans'),
    gender: field(form, 'gender'),
    case: field(form, 'case'),
    forms: field(form, 'forms'),
    ja: field(form, 'ja'),
    ex: field(form, 'ex'),
    exJa: field(form, 'exJa'),
    note: field(form, 'note'),
    tags: splitTags(field(form, 'tags')),
  };
}

/**
 * 見出し語の表示(性のある名詞は冠詞を付けて「der Hund」)。esc 済み。
 * 性のある名詞は 1 つの枠を冠詞の側(濃い色)と名詞の側(薄い色)に塗り分ける(T-5.16。Docs/23_Screens.md §5)。
 * 色の値は index.html の CSS 変数だけが持つ。文字は core の headword と同じ。
 * @param {Pick<Word, 'en' | 'gender'>} w
 * @returns {string}
 */
export function headHtml(w) {
  const a = articleOf(w);
  return a ? `<span class="hw gen-${w.gender}"><span class="art">${a}</span> ${esc(w.en)}</span>` : esc(w.en);
}

/**
 * 語の種別・品詞・自他の短い表示。ドイツ語は品詞の後ろに格支配を添える(「動(4格)」)。変化は formsHtml が別の行に出す。
 * @param {Word} w
 * @returns {string}
 */
export function posLine(w) {
  const ph = isPhrase(w);
  return `<span class="kind${ph ? ' ph' : ''}">${ph ? KIND_NAMES.phrase : KIND_NAMES.word}</span> ${posChips(w)}${w.case ? `(${esc(w.case)})` : ''}${transBadge(w)}`;
}

/**
 * 品詞の印(T-5.11)。品詞ごとに、その品詞の色の地と文字の印にする(「形/副」は 2 つの印を「/」でつなぐ)。品詞が空なら「品詞なし」。
 * 色の鍵は core の posColorParts が決め、色の値は index.html の CSS 変数だけが持つ。
 * @param {Pick<Word, 'pos' | 'kind'>} w
 * @returns {string}
 */
export function posChips(w) {
  return posColorParts(w).map((p) => `<span class="pc k-${p.key}">${p.label ? esc(p.label) : '品詞なし'}</span>`).join('/');
}

/**
 * 品詞の色の帯の style 属性(T-5.11。学習のカードの上端は 90deg、単語帳の各語の左端は 180deg)。
 * 品詞が 2 つ以上なら、帯をその数で等分した色の並びにする。鍵は決まった文字だけなので esc は要らない。
 * @param {Pick<Word, 'pos' | 'kind'>} w
 * @param {'90deg' | '180deg'} dir
 * @returns {string}
 */
export function stripeStyle(w, dir) {
  const keys = posColorKeys(w);
  const at = (/** @type {number} */ i) => `${Math.round((i * 100) / keys.length)}%`;
  const v = keys.length === 1
    ? `var(--pos-${keys[0]})`
    : `linear-gradient(${dir},${keys.map((k, i) => `var(--pos-${k}) ${at(i)} ${at(i + 1)}`).join(',')})`;
  return ` style="--stripe:${v}"`;
}

/**
 * 形の名前を印にする class。不規則な形があればその色、過去分詞が規則どおりで ist だけが目印なら ist の色。
 * @param {import('../core/irregular.js').MarkedFormPart} p
 * @returns {string}
 */
function irrClass(p) {
  if (p.spans.some((s) => s.mark === 'irregular')) return ` irr irr-${p.color}`;
  return p.spans.some((s) => s.mark === 'sein') ? ' irr irr-sein' : '';
}

/**
 * 形の一部分。規則形と違う文字は、続くものを 1 つの span にまとめる。
 * @param {import('../core/irregular.js').FormSpan} s
 * @returns {string}
 */
function spanHtml(s) {
  if (!s.mark) return esc(s.text);
  if (s.mark === 'sein') return `<span class="ir irr-sein"><span class="ch">${esc(s.text)}</span></span>`;
  /** @type {{ on: boolean, text: string }[]} */
  const runs = [];
  [...s.text].forEach((c, i) => {
    const on = !!s.changed?.[i];
    const last = runs[runs.length - 1];
    if (last && last.on === on) last.text += c; else runs.push({ on, text: c });
  });
  return `<span class="ir">${runs.map((r) => (r.on ? `<span class="ch">${esc(r.text)}</span>` : esc(r.text))).join('')}</span>`;
}

/**
 * 変化の行(T-5.12)。見出し語の下に置き、形ごとに名前を添える(「fährt(3単現) / fuhr(過去) / ist gefahren(完了)」)。
 * 不規則な形には地を敷き、規則形と違う文字に色を付け、形の名前を印にする(T-5.17)。完了の ist は別の色にする。
 * 形と名前の組・強調する部分は core の markedFormParts が決め、ここは HTML にするだけ。変化を持たない語(英語の語を含む)は空。
 * @param {Word} w
 * @param {Readonly<import('../core/lang.js').LangSpec>} lang 語の言語(混合の単語帳ではページの言語と違うので、呼ぶ側が渡す。Docs/26_Languages.md §2)
 * @returns {string}
 */
export function formsHtml(w, lang) {
  const parts = markedFormParts(w);
  if (!parts.length) return '';
  return `<div class="forms-row">${parts.map((p) => (p.form
    ? `<span class="fm${irrClass(p)}"><b lang="${lang.htmlLang}">${p.spans.map(spanHtml).join('')}</b><small>${esc(p.label)}</small></span>`
    : `<span class="none">${esc(p.label)}</span>`)).join('')}</div>`;
}

/**
 * 動詞の自他の印(既存アプリと同じ 他 / 自 / 他自。色で分け、説明を title に持たせる)。自他が無ければ空。
 * @param {Pick<Word, 'trans'>} w
 * @returns {string}
 */
export function transBadge(w) {
  const t = w.trans ? TRANS_LABEL[w.trans] : undefined;
  if (!t) return '';
  const cls = w.trans === 'vt/vi' ? 'both' : w.trans;
  return ` <span class="tr ${cls}" title="${esc(t.title)}">${t.mark}</span>`;
}

/**
 * 意味の表示。半角かっこの品詞・自他のラベル((名)(動)(他)(自)など。依頼文 v2 が付けさせる)を小さな印にする。
 * 利用者の入力なので、先に esc を通す(ラベルの文字は esc で変わらない)。
 * @param {string | undefined} ja
 * @returns {string}
 */
export function jaHtml(ja) {
  return esc(ja ?? '').replace(/\((名|動|形|副|前|接|自|他)\)/g, '<span class="jl">$1</span>');
}

// --- 入力の補助(ドイツ語の「a:」→「ä」と ß などのボタン。言語の設定の typing) -------------------------------

/**
 * 文字のボタンの列。言語が入力の補助を持たなければ空。
 * @returns {string}
 */
export function typingButtons() {
  if (!LANG.typing) return '';
  return `<div class="typing" role="group" aria-label="文字を入れる">${LANG.typing.buttons
    .map((c) => `<button type="button" data-type-char="${esc(c)}" aria-label="${esc(c)} を入れる">${esc(c)}</button>`).join('')}
    <span class="hint">「a:」「o:」「u:」と打つと ä ö ü になります</span></div>`;
}

/** 補助を付けた画面の根(描き直しても同じ要素なので、1 回だけ付ける) */
const bound = new WeakSet();
/** 最後に触った、補助の対象の入力欄(ボタンはそこへ入れる) */
let lastField = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (null);

/**
 * data-typing の入力欄に、打った文字列の置き換えと、文字のボタンを効かせる。言語が補助を持たなければ何もしない。
 * @param {HTMLElement} root
 */
export function bindTyping(root) {
  const t = LANG.typing;
  if (!t || bound.has(root)) return;
  bound.add(root);
  const isField = (/** @type {EventTarget | null} */ el) =>
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.dataset.typing !== undefined ? el : null;
  root.addEventListener('focusin', (e) => {
    const el = isField(e.target);
    if (el) lastField = el;
  });
  root.addEventListener('input', (e) => {
    const el = isField(e.target);
    if (!el || /** @type {InputEvent} */ (e).isComposing) return;
    const caret = el.selectionStart ?? el.value.length;
    let before = el.value.slice(0, caret);
    let after = el.value.slice(caret);
    for (const [from, to] of Object.entries(t.replace)) {
      before = before.split(from).join(to);
      after = after.split(from).join(to);
    }
    if (before + after === el.value) return;
    el.value = before + after;
    el.setSelectionRange(before.length, before.length);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // ボタンを押しても入力欄のフォーカスを奪わない(押した位置に入れる)
  root.addEventListener('mousedown', (e) => {
    if (e.target instanceof Element && e.target.closest('[data-type-char]')) e.preventDefault();
  });
  root.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-type-char]') : null;
    if (!(b instanceof HTMLElement)) return;
    const el = lastField && root.contains(lastField) ? lastField : isField(root.querySelector('[data-typing]'));
    if (!el) return;
    const c = b.dataset.typeChar ?? '';
    const s = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? s;
    el.value = el.value.slice(0, s) + c + el.value.slice(end);
    el.focus();
    el.setSelectionRange(s + c.length, s + c.length);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
