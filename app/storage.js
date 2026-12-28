// 保存層: 端末内(IndexedDB)に単語帳の全体を置く。規則は Docs/22_Storage.md。
// 置く形はバックアップと同じ(core/backup.js の toBackup)で、読むときも同じ読み手(readBackup)を通す。
// こうすると、保存した中身も INV-3(過去の版をすべて読める)の対象になる。
// IndexedDB の実体は引数で受け取る(ブラウザでは indexedDB、Node のテストでは fake-indexeddb)。

import { toBackup, readBackup } from '../core/backup.js';
import { emptyBook } from '../core/book.js';
import { addedRows, missingRows } from '../core/answerRows.js';
import { DEFAULT_SCHEME } from '../core/scoreOrder.js';
import { LANG } from './lang.js';

/** @typedef {import('../core/book.js').Book} Book */

/**
 * データベース名。新LP版(tango-lp)は授業版(tango-drill)と同じ hirano-soura.github.io に置くため、名前を変えて単語帳を分ける
 * (IndexedDB はオリジンで分かれ、パスでは分かれない。Docs/22_Storage.md §4・UPSTREAM.md)。
 * 授業版の名前 UPSTREAM_DB_NAME へ戻すと、同じブラウザで授業版と同じ単語帳を読み書きする(tests/app/storage.test.js が落とす)。
 * 名前の正は言語の設定(core/lang.js の dbName)。既定は画面の言語(app/lang.js の LANG)の名前で、混合のページは言語ごとの保存層を openStorage の lang で開き分ける。
 */
export const DB_NAME = LANG.dbName;
/** 授業版のデータベース名(検査で「戻っていない」ことを確かめるためだけに使う) */
export const UPSTREAM_DB_NAME = 'tango-drill';
const DB_VERSION = 1;
const STORE = 'kv';
/** 今の単語帳 */
const BOOK = 'book';
/** 復元(C1)の直前の単語帳。次の復元まで残し、元に戻すと消す。値 null は「復元の直前に何も保存されていなかった」 */
const UNDO = 'undo';
/** 設定。単語帳とは別に置き、バックアップには入れない(端末ごとの好み) */
const SETTINGS = 'settings';
/**
 * 回答の記録(1 回答 1 行。core/answerRows.js の AnswerRow)。1 行を 1 つのキー [ANSWER, 日時, 語の鍵] に置き、足すだけで書き換えない。
 * データベースの版は上げない(同じ kv に置く。前の版のアプリは、このキーを読まずにそのまま残す)。Docs/22_Storage.md §4.1
 */
const ANSWER = 'answer';
/** @param {import('../core/answerRows.js').AnswerRow} r */
const answerKey = (r) => [ANSWER, r.t, r.key];
/** 回答の記録のキーの範囲(配列のキーは、どの配列よりも空の配列を後ろの要素に持つものが大きい) */
const answerRange = () => IDBKeyRange.bound([ANSWER], [ANSWER, []]);

/**
 * 設定。項目を足すときは DEFAULT_SETTINGS にも足す(保存してある古い設定に無い項目は既定値で補う)。
 * @typedef {object} Settings
 * @property {boolean} useBuiltin 4 択の誤答に内蔵語彙を使う(Docs/21_Quiz.md §1)
 * @property {boolean} speechAuto 問題を出したときに見出し語を自動で読み上げる(Docs/24_Speech.md)
 * @property {string} speechVoice 読み上げに使う音声の voiceURI。空なら自動で選ぶ(Docs/24_Speech.md)
 * @property {number} speechRate 読み上げの速さ(core/speech.js の RATES)
 * @property {string[]} noticesSeen 読んだお知らせの id(core/notices.js。Docs/25_Notices.md)
 * @property {string} studySource 学習タブで最後に選んだ出題する語(スコア出題の方式の名前・mix・出題順。Docs/21_Quiz.md §8)
 */

/** @type {Readonly<Settings>} */
export const DEFAULT_SETTINGS = Object.freeze({
  useBuiltin: true, speechAuto: false, speechVoice: '', speechRate: 0.9,
  noticesSeen: /** @type {string[]} */ (/** @type {unknown} */ (Object.freeze([]))),
  studySource: DEFAULT_SCHEME,
});

/**
 * @typedef {object} StorageOptions
 * @property {string} [name] データベース名(既定: 言語の設定の dbName)
 * @property {import('../core/lang.js').LangSpec} [lang] 単語帳の言語(既定: app/lang.js の LANG)。保存する形と読み方を決める
 * @property {() => string} [now] 保存した日時(ISO 8601)を返す。既定は現在時刻
 */

/**
 * @typedef {object} Loaded
 * @property {Book} book
 * @property {string[]} warnings 読み手が知らせること(版の違いで捨てた項目など)
 */

/**
 * @typedef {object} Storage
 * @property {(today: string) => Promise<Loaded>} load 何も保存されていなければ空の単語帳を返す
 * @property {(book: Book) => Promise<void>} save 渡した単語帳で全体を上書きする。画面の操作には使わない(別のタブが書いた分を消す。update を使う)
 * @property {(today: string, fn: (book: Book) => Book | null) => Promise<Book>} update 保存してある単語帳を読み、fn で変えた単語帳を書く。
 *   fn が null を返したら何も書かず、読んだ単語帳を返す。
 *   読むと書くを 1 つのトランザクションで行う(別のタブ・混合のページが同じ単語帳に書いた分を上書きしない。Docs/22_Storage.md §4)。書いた単語帳を返す
 * @property {(book: Book) => Promise<void>} restore 今の単語帳を退避してから、渡した単語帳で置き換える(C1)
 * @property {() => Promise<boolean>} canUndo 復元の直前の単語帳が退避してあるか
 * @property {() => Promise<void>} undoRestore 退避した単語帳に戻し、退避を消す。復元のあとの変更は消える
 * @property {() => Promise<import('../core/answerRows.js').AnswerRow[]>} answers 回答の記録(1 回答 1 行。日時の古い順)。update が回答と同じ書き込みで足す
 * @property {(today: string) => Promise<number>} syncAnswers 単語帳の回答ログにあって回答の記録に無い分を写す(この記録を入れる前の回答・復元した単語帳の回答)。写した行数を返す
 * @property {() => Promise<Settings>} loadSettings 保存してある設定。無い項目・型の違う項目は既定値で補う
 * @property {(settings: Settings) => Promise<void>} saveSettings
 * @property {() => void} close
 */

/**
 * @param {IDBFactory} factory
 * @param {StorageOptions} [opts]
 * @returns {Promise<Storage>}
 */
export async function openStorage(factory, opts = {}) {
  const now = opts.now ?? (() => new Date().toISOString());
  const lang = opts.lang ?? LANG;
  const db = await openDb(factory, opts.name ?? lang.dbName);

  return {
    async load(today) {
      const raw = await get(db, BOOK);
      if (raw === undefined) return { book: emptyBook(), warnings: [] };
      const r = readBackup(raw, { today, lang });
      // 読めない中身を空の単語帳として扱うと、次の保存で上書きして失う。読めないことを呼ぶ側に伝える
      if (r.fatal !== undefined || !r.book) throw new Error('保存してある単語帳が読めません: ' + r.fatal);
      return { book: r.book, warnings: r.warnings };
    },

    async save(book) {
      await write(db, (s) => {
        s.put(toBackup(book, now(), lang), BOOK);
      });
    },

    async update(today, fn) {
      /** @type {Book | undefined} */
      let next;
      /** @type {unknown} */
      let fail;
      try {
        await write(db, (s) => {
          const req = s.get(BOOK);
          req.onsuccess = () => {
            try {
              let cur = emptyBook();
              if (req.result !== undefined) {
                const r = readBackup(req.result, { today, lang });
                if (r.fatal !== undefined || !r.book) throw new Error('保存してある単語帳が読めません: ' + r.fatal);
                cur = r.book;
              }
              const changed = fn(cur);
              next = changed ?? cur;
              if (changed) {
                s.put(toBackup(changed, now(), lang), BOOK);
                for (const r of addedRows(cur.records, changed.records)) s.put(r, answerKey(r));
              }
            } catch (e) {
              // 読めない・変えられないときは何も書かない(読めない中身を空の単語帳で上書きしない)
              fail = e;
              s.transaction.abort();
            }
          };
        });
      } catch (e) {
        throw fail ?? e;
      }
      return /** @type {Book} */ (next);
    },

    async restore(book) {
      await write(db, (s) => {
        const req = s.get(BOOK);
        req.onsuccess = () => {
          s.put(req.result === undefined ? null : req.result, UNDO);
          s.put(toBackup(book, now(), lang), BOOK);
        };
      });
    },

    async canUndo() {
      return (await get(db, UNDO)) !== undefined;
    },

    async undoRestore() {
      let missing = false;
      try {
        await write(db, (s) => {
          const req = s.get(UNDO);
          req.onsuccess = () => {
            const prev = req.result;
            if (prev === undefined) {
              missing = true;
              s.transaction.abort();
              return;
            }
            if (prev === null) s.delete(BOOK);
            else s.put(prev, BOOK);
            s.delete(UNDO);
          };
        });
      } catch (e) {
        if (missing) throw new Error('元に戻す単語帳がありません');
        throw e;
      }
    },

    answers() {
      return request(db, (s) => s.getAll(answerRange()));
    },

    async syncAnswers(today) {
      let n = 0;
      await write(db, (s) => {
        const raw = s.get(BOOK);
        const keys = s.getAllKeys(answerRange());
        // 要求は出した順に終わるので、ここでは raw も届いている
        keys.onsuccess = () => {
          if (raw.result === undefined) return;
          const { book } = readBackup(raw.result, { today, lang });
          if (!book) return; // 読めない単語帳は load が知らせる
          const known = new Set(/** @type {string[][]} */ (/** @type {unknown} */ (keys.result)).map((k) => k[1]));
          for (const r of missingRows(book.records, known)) {
            s.put(r, answerKey(r));
            n++;
          }
        };
      });
      return n;
    },

    async loadSettings() {
      const raw = await get(db, SETTINGS);
      /** @type {Settings} */
      const out = { ...DEFAULT_SETTINGS };
      if (typeof raw === 'object' && raw !== null) {
        for (const k of /** @type {(keyof Settings)[]} */ (Object.keys(DEFAULT_SETTINGS))) {
          const v = /** @type {Record<string, unknown>} */ (raw)[k];
          // 配列の項目(noticesSeen)は配列であることと、中身が文字列であることを見る
          if (Array.isArray(DEFAULT_SETTINGS[k])) {
            if (Array.isArray(v)) /** @type {Record<string, unknown>} */ (out)[k] = v.filter((x) => typeof x === 'string');
          } else if (typeof v === typeof DEFAULT_SETTINGS[k]) /** @type {Record<string, unknown>} */ (out)[k] = v;
        }
      }
      return out;
    },

    async saveSettings(settings) {
      await write(db, (s) => {
        s.put({ ...settings }, SETTINGS);
      });
    },

    close() {
      db.close();
    },
  };
}

/**
 * @param {IDBFactory} factory
 * @param {string} name
 * @returns {Promise<IDBDatabase>}
 */
function openDb(factory, name) {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('他のタブがデータベースを使っているため開けません'));
  });
}

/**
 * @param {IDBDatabase} db
 * @param {string} key
 * @returns {Promise<unknown>}
 */
function get(db, key) {
  return request(db, (s) => s.get(key));
}

/**
 * 1 回の読み取り。
 * @template T
 * @param {IDBDatabase} db
 * @param {(store: IDBObjectStore) => IDBRequest<T>} body
 * @returns {Promise<T>}
 */
function request(db, body) {
  return new Promise((resolve, reject) => {
    const req = body(db.transaction(STORE, 'readonly').objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * 1 つのトランザクションで書く。全部書けるか、何も書かないかのどちらかになる。
 * @param {IDBDatabase} db
 * @param {(store: IDBObjectStore) => void} body
 * @returns {Promise<void>}
 */
function write(db, body) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('保存を取り消しました'));
    body(tx.objectStore(STORE));
  });
}
