// 画面の入口: 保存層を開き、7 つのタブを切り替える。単語帳を変える操作は commit を通す
// (バックアップからの復元とその取り消しだけは restore / undoRestore を通す)。
// 「元に戻す」は直前の追加・編集・削除・取り込みの確定だけを 1 段取り消す(次に単語帳を変えると消える)。
// 回答と印は answer / toggleStar を通す。どの操作も、保存してある単語帳を読み直してから変更を当てて書く(Docs/22_Storage.md §4)。
// 混合の単語帳(?lang=all。Docs/26_Languages.md §5)は、画面で開ける言語の単語帳をすべて開き、まとめた読み取り用の形を見せる。
// 混合では回答と印を元の言語の単語帳に書き、まとめ直す。混合の形は保存しない。

import { openStorage } from './storage.js';
import { today, esc, actionOf } from './dom.js';
import { dayRange, readRecords, countRow } from './todayCount.js';
import * as speech from './speech.js';
import * as study from './tabs/study.js';
import * as list from './tabs/list.js';
import * as add from './tabs/add.js';
import * as stats from './tabs/stats.js';
import * as settings from './tabs/settings.js';
import * as qa from './tabs/qa.js';
import * as notice from './tabs/notice.js';
import { NOTICES as ALL_NOTICES, noticesForLangs, unreadImportant, unreadIds } from '../core/notices.js';
import { recordAnswer } from '../core/review.js';
import { dayCount } from '../core/todayCount.js';
import { toggleStar, undoChange } from '../core/book.js';
import { keyOf, nsOf } from '../core/word.js';
import { mergeBooks } from '../core/multiBook.js';
import { LANG, IS_DEFAULT, IS_MIXED, BOOK_LANGS, OTHER_LANGS, ALL_LANG_NAMES, MIXED_DB_NAME, PAGE, PAGES, START_TAB, pageHref, langOf } from './lang.js';

/** このページに出すお知らせ(自他のお知らせは英語だけ)。混合のページは、まとめる言語のお知らせを合わせる */
const NOTICES = noticesForLangs(ALL_NOTICES, BOOK_LANGS);

/** @typedef {import('./dom.js').Ctx} Ctx */
/** @typedef {import('./dom.js').TabId} TabId */
/** @typedef {import('../core/book.js').Book} Book */
/** @typedef {import('./storage.js').Settings} Settings */
/** @typedef {import('./storage.js').Storage} Storage */
/** @typedef {import('../core/word.js').Word} Word */
/** @typedef {import('../core/multiBook.js').Merged} Merged */

/** @type {[TabId, string, { render: (ctx: Ctx) => void }][]} */
const TABS = [
  ['study', '学習', study],
  ['list', '単語帳', list],
  ['add', '追加', add],
  ['stats', '記録', stats],
  ['settings', '設定', settings],
  ['qa', 'Q&A', qa],
  ['notice', '通知', notice],
];

const content = /** @type {HTMLElement} */ (document.getElementById('content'));
const nav = /** @type {HTMLElement} */ (document.getElementById('tabs'));
const todayRow = /** @type {HTMLElement} */ (document.getElementById('today-row'));
const toast = /** @type {HTMLElement} */ (document.getElementById('toast'));
const langNav = /** @type {HTMLElement | null} */ (document.getElementById('langs'));

/**
 * 混合のページの単語帳。言語ごとの保存層と単語帳と、まとめた形。
 * @typedef {object} MixedState
 * @property {Storage[]} stores BOOK_LANGS と同じ並び
 * @property {Book[]} books BOOK_LANGS と同じ並び
 * @property {Record<string, string>} voices 言語の ID → その言語の単語帳で選んだ声(speechVoice)
 * @property {Merged} merged
 */

async function main() {
  // 英語(既定)以外の単語帳と混合のページは、見出しとタブの名前に言語を出す(英語は授業版と同じ見た目)
  if (!IS_DEFAULT) {
    const h1 = document.querySelector('header h1');
    if (h1) h1.textContent = `${h1.textContent}(${PAGE.name})`;
    document.title = `${document.title}(${PAGE.name})`;
  }
  // 1 つの言語の単語帳では、その言語の保存層が単語帳と設定を持つ。混合では設定だけを混合のデータベースに置く
  const storage = IS_MIXED ? await openStorage(indexedDB, { name: MIXED_DB_NAME }) : await openStorage(indexedDB);
  /** @type {MixedState | null} */
  let mixed = null;
  /** @type {import('./storage.js').Loaded} */
  let loaded;
  if (IS_MIXED) {
    const stores = await Promise.all(BOOK_LANGS.map((lang) => openStorage(indexedDB, { lang })));
    const parts = await Promise.all(stores.map((s) => s.load(today())));
    const sets = await Promise.all(stores.map((s) => s.loadSettings()));
    const books = parts.map((p) => p.book);
    mixed = {
      stores, books,
      voices: Object.fromEntries(BOOK_LANGS.map((l, i) => [l.id, sets[i].speechVoice])),
      merged: mergeBooks(BOOK_LANGS.map((lang, i) => ({ lang, book: books[i] }))),
    };
    loaded = { book: mixed.merged.book, warnings: parts.flatMap((p, i) => p.warnings.map((w) => `${BOOK_LANGS[i].name}: ${w}`)) };
  } else {
    loaded = await storage.load(today());
  }
  // 回答の記録(1 回答 1 行)に、まだ写していない回答を足す。失敗しても学習は止めない(CSV を保存するときにもう一度写す)
  const answerStores = mixed ? mixed.stores : [storage];
  const syncAnswers = () => Promise.all(answerStores.map((s) => s.syncAnswers(today())));
  syncAnswers().catch(() => {});
  const app = {
    book: loaded.book,
    settings: await storage.loadSettings(),
    /** @type {TabId} */ tab: START_TAB ?? (loaded.book.words.length ? 'study' : 'add'),
    /** @type {{ label: string, before: Book, after: Book } | null} */ undo: null,
    /** @type {string} */ note: loaded.warnings.length ? '保存してある単語帳を読むときの注意: ' + loaded.warnings.join(' / ') : '',
    restoreUndo: IS_MIXED ? false : await storage.canUndo(),
    /** 開いていない言語の記録(今日の回答した語・回答数にだけ使う) */
    others: await readRecords(indexedDB, OTHER_LANGS, today()),
  };

  /**
   * 語の元の単語帳に、読んでから 1 件の変更を書く(回答と印)。混合では、書いた言語の単語帳だけを入れ替えてまとめ直す。
   * @param {string} key 今のページの形での語の鍵(混合なら言語付き)
   * @param {(book: Book, key: string) => Book} fn 元の単語帳と、その単語帳での鍵を受け取る
   */
  async function updateOne(key, fn) {
    if (!mixed) {
      app.book = await storage.update(today(), (b) => fn(b, key));
    } else {
      const o = mixed.merged.origin.get(key);
      if (!o) throw new Error('混合の単語帳に無い語です: ' + key);
      const i = BOOK_LANGS.indexOf(o.lang);
      mixed.books[i] = await mixed.stores[i].update(today(), (b) => fn(b, o.key));
      mixed.merged = mergeBooks(BOOK_LANGS.map((lang, j) => ({ lang, book: /** @type {MixedState} */ (mixed).books[j] })));
      app.book = mixed.merged.book;
    }
    app.undo = null;
    app.note = '';
  }

  /** 混合の形は保存しない(core/backup.js の toBackup も止める)。混合のタブは answer・toggleStar を使う */
  const noMixed = () => Promise.reject(new Error('混合の単語帳では、語の追加・編集・削除・バックアップは各言語の単語帳で行います'));

  /** @type {Ctx} */
  const ctx = {
    root: content,
    get book() { return app.book; },
    get settings() { return app.settings; },
    get today() { return today(); },
    async commit(op) {
      if (mixed) return noMixed();
      /** @type {typeof app.undo} */
      let undo = null;
      app.book = await storage.update(today(), (before) => {
        const c = op(before);
        if (!c) return null;
        undo = { label: c.undoLabel, before, after: c.book };
        return c.book;
      });
      if (undo) {
        app.undo = undo;
        app.note = '';
      }
      render();
    },
    async reload() {
      if (!mixed) app.book = (await storage.load(today())).book;
      return app.book;
    },
    async setSettings(next) {
      // 保存を待つ前に今の設定にする。待ってからだと、続けて変えた操作(音声を選んだ直後に速さを選ぶ等)が
      // 古い設定をもとに次の保存を作り、先の変更を消す(Docs/52_Pitfalls.md P-14)
      app.settings = next;
      await storage.saveSettings(next);
      render();
    },
    // 復元の「元に戻す」は 1 段の「元に戻す」とは別に、保存層に退避して次の復元まで残す(Docs/22_Storage.md §3)
    async restore(next) {
      if (mixed) return noMixed();
      await storage.restore(next);
      app.book = next;
      app.undo = null;
      app.restoreUndo = true;
      app.note = '';
      render();
    },
    get canUndoRestore() { return app.restoreUndo; },
    async undoRestore() {
      if (mixed) return noMixed();
      await storage.undoRestore();
      // 退避はもう消えている。このあと読み直しに失敗しても、戻すボタンを出し続けない
      app.restoreUndo = false;
      app.undo = null;
      let back;
      try {
        back = await storage.load(today());
      } catch (e) {
        // 画面の単語帳と保存した中身がずれたまま続けない(次の保存で上書きして失うため)
        nav.onclick = null;
        toast.hidden = true;
        showFatal(e);
        return;
      }
      app.book = back.book;
      app.note = back.warnings.length ? '保存してある単語帳を読むときの注意: ' + back.warnings.join(' / ') : '';
      render();
    },
    go(tab) {
      speech.stop();
      app.tab = tab;
      app.undo = null;
      if (tab === 'notice') readNotices();
      render();
    },
    rerender: () => render(),
    mixed: IS_MIXED,
    langOf: (w) => (mixed ? langOf(nsOf(w)) ?? LANG : LANG),
    async answer(w, ok, self, at, meta) {
      const m = mixed ? { ...meta, from: PAGE.id } : meta;
      await updateOne(keyOf(w), (b, k) => ({ ...b, records: recordAnswer(b.records, k, ok, self, at, m) }));
      render();
    },
    async answerRows() {
      await syncAnswers();
      const parts = await Promise.all(answerStores.map((s) => s.answers()));
      return parts.flatMap((rows, i) => rows.map((r) => ({ ...r, lang: BOOK_LANGS[i].id })));
    },
    async toggleStar(key) {
      await updateOne(key, (b, k) => toggleStar(b, k));
      render();
    },
    get todayCount() {
      return {
        ...dayCount([app.book.records, ...app.others.records], dayRange()),
        scope: ALL_LANG_NAMES.join('と'),
        unread: app.others.unread,
      };
    },
    speechOf: (w) => (mixed ? { ...app.settings, speechVoice: mixed.voices[ctx.langOf(w).id] ?? '' } : app.settings),
  };

  /**
   * 通知タブを開いたら、まだ読んでいないお知らせを既読にする(赤い点はすぐ消す)。
   * 保存に失敗したら、次に開いたときにまた点が出る(読み直せば消える)。Docs/25_Notices.md
   */
  function readNotices() {
    const fresh = unreadIds(NOTICES, app.settings.noticesSeen);
    notice.setFresh(fresh);
    if (!fresh.length) return;
    app.settings = { ...app.settings, noticesSeen: [...app.settings.noticesSeen, ...fresh] };
    storage.saveSettings(app.settings).catch(() => {});
  }

  /** 言語の切り替えの行(混合・英語・ドイツ語 …)。押すと、今のタブのままそのページを開き直す(Docs/23_Screens.md §1) */
  function renderLangs() {
    if (!langNav) return;
    langNav.innerHTML = PAGES.map((p) => p.id === PAGE.id
      ? `<a href="${pageHref(p.id, app.tab)}" aria-current="page">${esc(p.name)}</a>`
      : `<a href="${pageHref(p.id, app.tab)}">${esc(p.name)}</a>`).join('');
  }

  /** 見出しの下の行に、今日の回答した語と回答数を出す(Docs/23_Screens.md §1) */
  function renderToday() {
    const t = ctx.todayCount;
    todayRow.innerHTML = countRow(t);
    todayRow.title = `${t.scope}の合計${t.unread.length ? `。${t.unread.join('と')}は読めないので入っていません` : ''}`;
  }

  function render() {
    renderLangs();
    // 読んでいない重要なお知らせがあれば、通知タブのボタンの右上に赤い点を出す(名前は変えず、説明で知らせる)
    const unread = unreadImportant(NOTICES, app.settings.noticesSeen).length > 0;
    nav.innerHTML = TABS.map(([id, label]) => {
      const dot = id === 'notice' && unread;
      return `<button role="tab" data-tab="${id}" aria-selected="${app.tab === id}" class="${app.tab === id ? 'active' : ''}"` +
        `${dot ? ' aria-describedby="notice-unread"' : ''}>${esc(label)}${dot ? '<span class="dot" aria-hidden="true"></span>' : ''}</button>`;
    }).join('') + (unread ? '<span id="notice-unread" hidden>読んでいない重要なお知らせがあります</span>' : '');
    renderToday();
    const tab = TABS.find(([id]) => id === app.tab) ?? TABS[0];
    content.onclick = null;
    content.onchange = null;
    tab[2].render(ctx);
    renderToast();
  }

  function renderToast() {
    if (app.undo) {
      toast.innerHTML = `<span>${esc(app.undo.label)}</span><button data-action="undo">元に戻す</button>`;
    } else if (app.note) {
      toast.innerHTML = `<span>${esc(app.note)}</span><button data-action="dismiss">閉じる</button>`;
    } else {
      toast.innerHTML = '';
    }
    toast.hidden = !toast.innerHTML;
  }

  nav.onclick = (e) => {
    const t = e.target instanceof Element ? /** @type {HTMLElement | null} */ (e.target.closest('[data-tab]')) : null;
    if (t?.dataset.tab) ctx.go(/** @type {TabId} */ (t.dataset.tab));
  };
  toast.onclick = async (e) => {
    const act = actionOf(e)?.dataset.action;
    if (act === 'undo' && app.undo) {
      const { before, after } = app.undo;
      let done = false;
      app.book = await storage.update(today(), (cur) => {
        const back = undoChange(cur, before, after);
        done = back !== null;
        return back;
      });
      app.undo = null;
      app.note = done ? '元に戻しました' : '別のタブで単語帳が変わったため、元に戻せませんでした(単語帳は変えていません)';
      render();
    } else if (act === 'dismiss') {
      app.note = '';
      renderToast();
    }
  };
  // 音声の一覧はあとから届くことがある。届いたら、音声を使うタブを描き直す(読み上げのボタンと設定の一覧を出し直す)
  speech.onVoicesChanged(() => {
    if (app.tab === 'settings' || app.tab === 'study') render();
  });
  // 別のタブで答えた分と日付の変わり目を、画面に戻ったときに今日の数へ入れる。
  // 入力中の欄と解いている問題を描き直さないよう、見出しの数だけを変える(記録タブと学習の開始画面は中にも数を出すので、全体を描き直す)
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    app.others = await readRecords(indexedDB, OTHER_LANGS, today());
    if (content.querySelector('#sum-today, #study-today')) render();
    else renderToday();
  });
  // ?tab=notice で通知タブから始めたときも、タブを押して開いたとき(go)と同じく既読にする
  if (app.tab === 'notice') readNotices();
  render();
}

/**
 * 保存してある単語帳が読めないときの画面。空の単語帳として続けない(上書きして失うため)。
 * @param {unknown} e
 */
function showFatal(e) {
  content.onclick = null;
  content.onchange = null;
  content.innerHTML = `<div class="panel"><h2>単語帳を開けませんでした</h2><p class="msg err">${esc(e instanceof Error ? e.message : String(e))}</p>
    <p class="hint">アプリを更新してから開き直してください。データは消していません。</p></div>`;
}

main().catch(showFatal);
