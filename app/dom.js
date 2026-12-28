// 画面の共通部品: 文字のエスケープ・日付・ファイルの書き出し・各タブが受け取る文脈の型。

/** @typedef {import('../core/book.js').Book} Book */
/** @typedef {import('./storage.js').Settings} Settings */

/**
 * @typedef {'study' | 'list' | 'add' | 'stats' | 'settings' | 'qa' | 'notice'} TabId
 */

/**
 * 各タブの render が受け取る文脈。単語帳を変えるときは commit を通す(保存と「元に戻す」をここで揃える)。
 * 1 語の回答と印は answer / toggleStar を通す。どちらも、保存してある単語帳を読み直してから変更を当てて書く。
 * バックアップからの復元とその取り消しだけは restore / undoRestore を通す。
 * @typedef {object} Ctx
 * @property {HTMLElement} root タブの中身を描く場所
 * @property {Book} book 今の単語帳
 * @property {Settings} settings
 * @property {string} today 今日(YYYY-MM-DD)
 * @property {(op: (book: Book) => Change | null) => Promise<void>} commit 保存してある単語帳を読み直して op に渡し、返した単語帳を保存して描き直す
 *   (画面の book は、別のタブで変わっていれば古い。op は渡された book だけを使う)。op が null を返したら、保存せずに今の単語帳で描き直す
 * @property {() => Promise<Book>} reload 保存してある単語帳を読み直す(描き直さない)
 * @property {(next: Settings) => Promise<void>} setSettings
 * @property {(next: Book) => Promise<void>} restore バックアップで単語帳の全体を置き換える。直前の単語帳は次の復元まで退避する(Docs/22_Storage.md §3)
 * @property {boolean} canUndoRestore 復元の直前の単語帳が退避してあるか
 * @property {() => Promise<void>} undoRestore 退避した単語帳に戻す。復元のあとの変更は消える
 * @property {(tab: TabId) => void} go
 * @property {() => void} rerender
 * @property {boolean} mixed 混合の単語帳のページ(?lang=all)か。混合では book は各言語の単語帳をまとめた読み取り用の形で、commit・restore は使えない
 * @property {(w: Word) => Readonly<LangSpec>} langOf 語の言語(1 つの言語の単語帳ではその言語。混合では語の言語の印から引く)
 * @property {(w: Word, ok: boolean, self: boolean, at: string, meta: { scheme: string, P: number | string | null }) => Promise<void>} answer
 *   1 回の回答を、語の元の言語の単語帳に記録する(読んでから 1 件足して書く。Docs/22_Storage.md §4)。混合では回答ログに from: "all" を付ける
 * @property {() => Promise<(import('../core/answerRows.js').AnswerRow & { lang: string })[]>} answerRows 回答の記録(1 回答 1 行)に言語の ID を付けたもの。混合では各言語の分を合わせる(Docs/22_Storage.md §4.1)
 * @property {(key: string) => Promise<void>} toggleStar 語の印を付け外す(answer と同じく元の言語の単語帳に書く)
 * @property {import('./todayCount.js').TodayCount} todayCount 今日の回答した語と回答数(画面で開ける言語すべての合計)
 * @property {(w: Word) => Settings} speechOf 語を読み上げるときの設定(混合では、語の言語の単語帳で選んだ声にする)
 */

/**
 * commit に渡す変更の結果。undoLabel は「元に戻す」に添える文。
 * @typedef {{ book: Book, undoLabel: string }} Change
 */

/** @typedef {import('../core/word.js').Word} Word */
/** @typedef {import('../core/lang.js').LangSpec} LangSpec */

/**
 * HTML に埋め込む文字列のエスケープ。利用者の入力は必ずこれを通してから innerHTML に入れる。
 * @param {unknown} s
 * @returns {string}
 */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/**
 * 端末の時刻での日付(YYYY-MM-DD)。回と追加日はこの日付で数える。
 * @param {Date} [d]
 * @returns {string}
 */
export function today(d = new Date()) {
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * 文字列をファイルとして端末に保存させる(送信はしない。INV-1)。
 * @param {string} name
 * @param {string} text
 * @param {string} type
 */
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * フォームの入力欄の値(無ければ空文字)。
 * @param {HTMLFormElement} form
 * @param {string} name
 * @returns {string}
 */
export function field(form, name) {
  const el = form.elements.namedItem(name);
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement ? el.value : '';
}

/**
 * タグの入力欄(読点・カンマ区切り)を配列にする。
 * @param {string} s
 * @returns {string[]}
 */
export function splitTags(s) {
  return s.split(/[,、，]/).map((t) => t.trim()).filter(Boolean);
}

/**
 * クリックされた要素から data-action を持つ最も近い要素を探す。
 * @param {Event} e
 * @returns {HTMLElement | null}
 */
export function actionOf(e) {
  const t = e.target;
  return t instanceof Element ? /** @type {HTMLElement | null} */ (t.closest('[data-action]')) : null;
}

/** 開閉できる欄のうち、開いているもの(id)。描き直しても残す。既定は閉じている */
const openFolds = new Set();

/**
 * 開閉できる欄(details)の開始タグ。開閉は folds の記録に合わせる。
 * @param {string} id
 * @param {string} [cls] panel fold に足すクラス
 * @returns {string}
 */
export function foldOpen(id, cls = '') {
  return `<details class="panel fold${cls ? ' ' + cls : ''}" id="${id}"${openFolds.has(id) ? ' open' : ''}>`;
}

/**
 * 開閉できる欄を、次に描くときに開いた状態にする(別のタブからその欄へ案内するとき)。
 * @param {string} id
 */
export function unfold(id) {
  openFolds.add(id);
}

/**
 * 開閉を記録する(toggle は泡立たないので、取り付けた欄ごとに聞く)。
 * @param {ParentNode} root
 */
export function bindFolds(root) {
  for (const d of root.querySelectorAll('details.fold')) {
    d.addEventListener('toggle', () => {
      if (/** @type {HTMLDetailsElement} */ (d).open) openFolds.add(d.id);
      else openFolds.delete(d.id);
    });
  }
}
