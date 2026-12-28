// スコア出題: 語ごとの優先度 P の順に 1 問ずつ出す(案G・案E・案C)。ブラウザの API に触れない(INV-6)。
// 式・ハイパーパラメータ・枠の規則の正は Knowledge の Code/単語帳スコア出題/設計.md(§3・§4 の案G・§6・§11)。
// 案E と案C は案G の式に別のハイパーパラメータの組(プリセット)を渡したもの。規則は Docs/21_Quiz.md §8。

import { keyOf, nsOf, isPhrase } from './word.js';
import { answerLog } from './review.js';
import { shuffle } from './random.js';

/** @typedef {import('./word.js').Word} Word */
/** @typedef {import('./random.js').Rng} Rng */
/** @typedef {import('./book.js').Book} Book */
/** @typedef {import('./review.js').LogEntry} LogEntry */

/** 時間の単位はすべて時間(h) */
const HOUR = 3600 * 1000;

/**
 * 3 つの方式で共通の値(設計書 §3.2・§3.3・§11・§14。どれも仮値)。
 * - S0: 不知のときの推定の安定度(時間)
 * - NEW_RATE: 各問で新語の枠を使う確率
 * - WEEK_DAYS: 今週枠の対象 = 最も新しい追加日と、その WEEK_DAYS 日前までに足した語(混合の単語帳では言語ごとに求めて合わせる)
 * - PREV_DEFAULT: 前の学習日が無いときに、新語停止の判定で使う問題数(模擬の初期値)
 * - WRONG_AFTER: 誤答枠の対象にする、最後に間違えてからの時間(時間)。これより新しい誤答は優先度の順で出し直される
 */
export const SCORE_COMMON = Object.freeze({ S0: 2, NEW_RATE: 0.2, WEEK_DAYS: 6, PREV_DEFAULT: 30, WRONG_AFTER: 24 });

/**
 * 出題方式のハイパーパラメータの組(設計書 §6)。名前は版を含み、回答ログの scheme に残る。
 * 値を変えるときは版の名前を変えて足す(古い名前のログと区別するため)。
 * - c: 優先倍率(期限比 x が c に近い語を先に出す。1 で案E、十分大きいと案C と同じ順番)
 * - rStar: 目標再生確率 R*(期限 I = Ŝ ln(1/R*))
 * - m: 新語停止の倍率
 * - w: 今週枠の確率
 * - a: 初回の確信正答で Ŝ ← a S0 にする倍率
 * @typedef {object} ScoreScheme
 * @property {string} label 画面に出す名前(開発側の呼び名の案G・案E・案C は画面に出さない)
 * @property {string} desc 画面に出す一言の説明(ほかの方式との違い)
 * @property {number} c
 * @property {number} rStar
 * @property {number} m
 * @property {number} w
 * @property {number} a
 * @property {number} [wrong] 誤答枠の確率(設計書 §14)。無ければ枠を使わない
 */

/** @type {Readonly<Record<string, Readonly<ScoreScheme>>>} */
export const SCORE_SCHEMES = Object.freeze({
  'G-v2': Object.freeze({ label: 'おすすめ', desc: '期限を過ぎてしばらくたった語から出し、今週足した語を多めに混ぜます。初めから知っていた語(初めての回答で「わかる」と答えて正解した語)は約 40 日あとに回します。前に間違えたままの語を出し直す枠は、効果を確かめるため、日によって使ったり使わなかったりします。', c: 13, rStar: 0.74, m: 0.43, w: 0.58, a: 120 }),
  'E-v1': Object.freeze({ label: '早め重視', desc: '期限が来たばかりの語(まだ思い出せるうちの語)から出します。', c: 1, rStar: 0.85, m: 1, w: 0.25, a: 4 }),
  'C-v1': Object.freeze({ label: '取りこぼし重視', desc: '期限を最も過ぎた語(いちばん忘れていそうな語)から出します。今週足した語を多めに混ぜる枠は使いません。', c: 1e12, rStar: 0.85, m: 1, w: 0, a: 4 }),
});

/** 既定の出題方式(設計書 §6) */
export const DEFAULT_SCHEME = 'G-v2';

/**
 * 誤答枠の効果を測るための、日ごとの切り替え(設計書 §14)。枠を使う日と使わない日を無作為に割り当てる。
 * 割り当ては日付だけから決まるので、どの端末でも同じ日は同じになり、回答ログの日時から計算し直せる。
 * 計算し直せなくなるので、始めたあとで seed・block・dayStart・割り当ての式を変えない。変えるなら name も変える。
 * - scheme: 切り替える方式。使わない日はこの名前、使う日は name を回答ログの scheme に残す(使わない日の出題はこの方式そのもの)
 * - rate: 使う日の誤答枠の確率
 * - block: この日数ごとに、使う日と使わない日を同じ数だけ入れて混ぜる
 * - dayStart: 学習の日が変わる時刻(端末の時刻の時)。0 時をまたぐ学習の途中で切り替わらないように 4 時にする
 */
export const WRONG_TRIAL = Object.freeze({ scheme: 'G-v2', name: 'G-v3', rate: 0.2, block: 4, dayStart: 4, seed: 20261228 });

/** これより大きい c は案C(c → ∞)とみなす。今日の残りの数え方だけに使う */
const C_INFINITE = 1e6;

/**
 * @param {string} name
 * @returns {name is keyof typeof SCORE_SCHEMES}
 */
export function isScoreScheme(name) {
  return Object.prototype.hasOwnProperty.call(SCORE_SCHEMES, name);
}

/**
 * 1 回の回答の結果(設計書 §3.1)。ok = 確信正答 / mis = 思い違い / no = 不知。
 * 自己申告を導入する前の記録(self が null)で誤答なら不知とみなす。
 * @param {LogEntry} e
 * @returns {'ok' | 'mis' | 'no'}
 */
export function outcomeOf(e) {
  if (e.hist === 1) return 'ok';
  return e.self === 1 ? 'mis' : 'no';
}

/**
 * 回答の並び(古い順)から推定の安定度 Ŝ(時間)を作る(設計書 §3.2)。回答が無ければ null。
 * 時刻の分からない回答(t が null)の確信正答は、1.5Δt の項を省いて Ŝ ← 2.5Ŝ とする(§3.5)。
 * @param {readonly LogEntry[]} entries
 * @param {number} a 初回確信正答の倍率
 * @returns {number | null}
 */
export function stabilityOf(entries, a) {
  const S0 = SCORE_COMMON.S0;
  /** @type {number | null} */
  let S = null;
  /** @type {number | null} */
  let prevT = null;
  entries.forEach((e, i) => {
    const t = e.t === null ? null : Date.parse(e.t);
    const o = outcomeOf(e);
    if (o === 'ok') {
      if (i === 0 || S === null) S = a * S0;
      else {
        const dt = t !== null && prevT !== null ? (t - prevT) / HOUR : null;
        S = dt === null ? 2.5 * S : Math.max(2.5 * S, 1.5 * dt);
      }
    } else {
      S = o === 'mis' ? 0.5 * S0 : S0;
    }
    prevT = t;
  });
  return S;
}

/**
 * 案G の優先度(設計書 §4)。x = Δt / I(期限比)。
 * x ≥ 1 なら 2 + 1/(1 + |ln(x/c)|)(2 以上 3 以下)、x < 1 なら x。大きいほど先に出す。
 * @param {number} x
 * @param {number} c
 */
export function priority(x, c) {
  if (!(x >= 1)) return x;
  return 2 + 1 / (1 + Math.abs(Math.log(x) - Math.log(c)));
}

/**
 * 語の今の状態。回答の無い語は seen が false で、ほかは null。
 * @typedef {object} WordScore
 * @property {Word} word
 * @property {string} key
 * @property {boolean} seen
 * @property {boolean} wrong 最後の回答が不正解(思い違いか不知)か
 * @property {number | null} S 推定の安定度(時間)
 * @property {number | null} dt 最後に答えてからの時間(時間)
 * @property {number | null} x 期限比 Δt / I
 * @property {number | null} P 優先度
 * @property {number | null} R 保持率(推定の再生確率 e^(-Δt/Ŝ))
 */

/**
 * 最後に答えた時刻(ミリ秒)。ログの最後の時刻 → last → 追加日の 0 時(端末の時刻)の順に探す。どれも無ければ null。
 * @param {Book} book
 * @param {string} key
 * @param {readonly LogEntry[]} entries
 * @returns {number | null}
 */
function lastTime(book, key, entries) {
  for (let i = entries.length - 1; i >= 0; i--) {
    const t = entries[i].t;
    if (t !== null) return Date.parse(t);
  }
  const last = book.records.last?.[key];
  if (last !== undefined) return Date.parse(last);
  const added = book.added[key];
  return added === undefined ? null : Date.parse(added + 'T00:00:00');
}

/**
 * 1 語の状態を計算する。
 * @param {Book} book
 * @param {Word} word
 * @param {ScoreScheme} scheme
 * @param {number} now 今の時刻(ミリ秒)
 * @returns {WordScore}
 */
export function scoreOf(book, word, scheme, now) {
  const key = keyOf(word);
  const entries = answerLog(book.records, key);
  if (!entries.length) return { word, key, seen: false, wrong: false, S: null, dt: null, x: null, P: null, R: null };
  const S = /** @type {number} */ (stabilityOf(entries, scheme.a));
  const lt = lastTime(book, key, entries);
  const dt = lt === null ? Infinity : Math.max(0, (now - lt) / HOUR);
  const x = dt / (S * Math.log(1 / scheme.rStar));
  return { word, key, seen: true, wrong: outcomeOf(entries[entries.length - 1]) !== 'ok', S, dt, x, P: priority(x, scheme.c), R: Math.exp(-dt / S) };
}

/**
 * 端末の時刻での日付(YYYY-MM-DD)。
 * @param {number} ms
 */
function localDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 前の学習日(今日より前で、回答ログのある最も新しい日)に答えた問題の数。無ければ SCORE_COMMON.PREV_DEFAULT。
 * 時刻の無いログ(t が null)は数えない。
 * @param {Book} book
 * @param {number} now
 */
export function prevDayCount(book, now) {
  const today = localDay(now);
  /** @type {Map<string, number>} */
  const perDay = new Map();
  for (const list of Object.values(book.records.log ?? {})) {
    for (const e of list) {
      if (e.t === null) continue;
      const d = localDay(Date.parse(e.t));
      if (d < today) perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
  }
  if (!perDay.size) return SCORE_COMMON.PREV_DEFAULT;
  const lastDay = [...perDay.keys()].sort().pop();
  return /** @type {number} */ (perDay.get(/** @type {string} */ (lastDay)));
}

/**
 * 日付(YYYY-MM-DD)から n 日前の日付。
 * @param {string} date
 * @param {number} n
 */
function daysBefore(date, n) {
  const d = new Date(Date.parse(date + 'T00:00:00Z') - n * 24 * HOUR);
  return d.toISOString().slice(0, 10);
}

/**
 * 学習の日の番号(暦の日ごとに 1 増える整数)。端末の時刻の WRONG_TRIAL.dayStart 時に変わる。
 * @param {number} now 時刻(ミリ秒)
 */
export function trialDay(now) {
  const d = new Date(now);
  const day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / (24 * HOUR);
  return d.getHours() < WRONG_TRIAL.dayStart ? day - 1 : day;
}

/**
 * 誤答枠を使う日か。block 日ごとに、使う日と使わない日を同じ数だけ並べて混ぜる。
 * @param {number} day trialDay の番号
 */
export function wrongSlotOn(day) {
  const { block, seed } = WRONG_TRIAL;
  const b = Math.floor(day / block);
  return shuffle(Array.from({ length: block }, (_, i) => i < block / 2), seeded(seed + b))[day - b * block];
}

/**
 * 種を決めた乱数(mulberry32)。
 * @param {number} seed
 * @returns {Rng}
 */
function seeded(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 選ばれている方式を、その時刻に実際に使う設定と、回答ログに残す版の名前にする(日ごとの切り替え)。
 * @param {string} id SCORE_SCHEMES の鍵
 * @param {number} now 時刻(ミリ秒)
 * @returns {{ name: string, scheme: Readonly<ScoreScheme> }}
 */
export function schemeAt(id, now) {
  const scheme = SCORE_SCHEMES[id];
  if (id !== WRONG_TRIAL.scheme || !wrongSlotOn(trialDay(now))) return { name: id, scheme };
  return { name: WRONG_TRIAL.name, scheme: { ...scheme, wrong: WRONG_TRIAL.rate } };
}

/**
 * @typedef {object} PickOptions
 * @property {ScoreScheme} scheme
 * @property {number} now 今の時刻(ミリ秒)
 * @property {Rng} [rng] 既定は Math.random
 * @property {'all' | 'word' | 'phrase'} [kind] 出題する種別(既定: all)
 * @property {ReadonlySet<string>} [exclude] 出さない語の鍵(直前に答えた語・この回にカードで見せた語)。
 *   これを除くと出せる語が無いときだけ、除いた語からも出す(直前に答えた語は、それしか無いときだけ出す)
 * @property {string} [lastKey] 直前に答えた語の鍵
 */

/**
 * 次に出す語と、どこから出したか。
 * - via: score = 優先度の順 / new = 新語の枠 / week = 今週枠 / wrong = 誤答枠
 * @typedef {object} Pick
 * @property {WordScore} item
 * @property {'score' | 'new' | 'week' | 'wrong'} via
 */

/**
 * 次に出す 1 語を選ぶ(設計書 §3.3・§3.4・§4)。単語帳の語だけを出す(INV-5)。出せる語が無ければ null。
 * 乱数を引く順序は模擬(Knowledge の exp/band.py の run)と同じ: 今週枠 → (枠の中で 0.5)/ 新語の枠。
 * 誤答枠を使う設定(wrong)では、その前に 1 回引く。
 * @param {Book} book
 * @param {PickOptions} opts
 * @returns {Pick | null}
 */
export function pickNext(book, opts) {
  const rng = opts.rng || Math.random;
  const kind = opts.kind || 'all';
  const words = book.words.filter((w) => w.ja && (kind === 'all' || isPhrase(w) === (kind === 'phrase')));
  const exclude = opts.exclude ?? new Set();
  let pool = words.filter((w) => !exclude.has(keyOf(w)));
  if (!pool.length) pool = words.filter((w) => keyOf(w) !== opts.lastKey);
  if (!pool.length) pool = words;
  if (!pool.length) return null;
  const sc = opts.scheme;
  const items = pool.map((w) => scoreOf(book, w, sc, opts.now));
  // 未出題の語は追加日の古い順(同じ日は単語帳の並び順)
  const unseen = sortByAdded(book, items.filter((s) => !s.seen));
  const seen = items.filter((s) => s.seen);

  // 誤答枠: 最後の回答が不正解で WRONG_AFTER 時間を過ぎた語のうち、最も新しく間違えた語。
  // 数日前に間違えた語は、優先度では期限の来た正解済みの語に負け続けるため(設計書 §14)
  if (sc.wrong && rng() < sc.wrong) {
    const old = seen.filter((s) => s.wrong && /** @type {number} */ (s.dt) > SCORE_COMMON.WRONG_AFTER);
    if (old.length) return { item: old.reduce((a, b) => (/** @type {number} */ (b.dt) < /** @type {number} */ (a.dt) ? b : a)), via: 'wrong' };
  }

  // 今週枠: 最も新しい追加日と、その WEEK_DAYS 日前までに足した語。
  // 混合の単語帳(?lang=all)では、言語の印ごとに最も新しい追加日を求め、各言語の今週の語を合わせる(印の無い単語帳では 1 つの束)
  if (rng() < sc.w) {
    const group = (/** @type {WordScore} */ s) => nsOf(s.word) ?? '';
    /** @type {Map<string, string>} */
    const newest = new Map();
    for (const s of items) {
      const d = book.added[s.key] ?? '';
      if (d > (newest.get(group(s)) ?? '')) newest.set(group(s), d);
    }
    const inWeek = (/** @type {WordScore} */ s) => {
      const n = newest.get(group(s)) ?? '';
      return (book.added[s.key] ?? '') >= (n ? daysBefore(n, SCORE_COMMON.WEEK_DAYS) : '');
    };
    const wSeen = seen.filter(inWeek);
    const wUnseen = unseen.filter(inWeek);
    if (wSeen.length && (!wUnseen.length || (Math.max(...wSeen.map((s) => /** @type {number} */ (s.x))) >= 1 && rng() < 0.5))) {
      return { item: best(wSeen), via: 'week' };
    }
    if (wUnseen.length) return { item: wUnseen[0], via: 'week' };
  }
  // 新語の枠と新語停止
  let useNew = rng() < SCORE_COMMON.NEW_RATE;
  if (useNew && seen.length && dueCount(seen) > sc.m * prevDayCount(book, opts.now)) useNew = false;
  if (unseen.length && (useNew || !seen.length)) return { item: unseen[0], via: 'new' };
  return { item: best(seen), via: 'score' };
}

/**
 * 最後に答えた語の鍵(last の日時が最も新しい語)。回答が無ければ undefined。
 * 学習を始め直したとき(開き直したときを含む)に、答えたばかりの語を先頭に出さないために pickNext の lastKey に渡す。
 * @param {Book} book
 * @returns {string | undefined}
 */
export function lastAnsweredKey(book) {
  /** @type {string | undefined} */
  let key;
  let at = '';
  for (const [k, t] of Object.entries(book.records.last ?? {})) if (t > at) { at = t; key = k; }
  return key;
}

/**
 * 優先度の最も大きい語(同じなら先の語)。
 * @param {readonly WordScore[]} list 出題済みの語(1 つ以上)
 */
function best(list) {
  let b = list[0];
  for (const s of list) if (/** @type {number} */ (s.P) > /** @type {number} */ (b.P)) b = s;
  return b;
}

/**
 * 期限の来た語(x ≥ 1)の数。新語停止の判定に使う。
 * @param {readonly WordScore[]} seen
 */
function dueCount(seen) {
  return seen.filter((s) => /** @type {number} */ (s.x) >= 1).length;
}

/**
 * @param {Book} book
 * @param {WordScore[]} list
 */
function sortByAdded(book, list) {
  const idx = new Map(book.words.map((w, i) => [keyOf(w), i]));
  return list.slice().sort((a, b) => {
    const da = book.added[a.key] ?? '', db = book.added[b.key] ?? '';
    if (da !== db) return da < db ? -1 : 1;
    return /** @type {number} */ (idx.get(a.key)) - /** @type {number} */ (idx.get(b.key));
  });
}

/**
 * 画面の「今日の残り」(設計書 §6・§11)。
 * - left: 優先する時期に達した語の数(x ≥ c。案C は x ≥ 1)。0 になったら区切りとして知らせる
 * - due: 期限の来た語の数(x ≥ 1)
 * - unseen: まだ出していない語の数
 * @typedef {object} ScoreSummary
 * @property {number} left
 * @property {number} due
 * @property {number} unseen
 */

/**
 * @param {Book} book
 * @param {ScoreScheme} scheme
 * @param {number} now
 * @param {'all' | 'word' | 'phrase'} [kind]
 * @returns {ScoreSummary}
 */
export function scoreSummary(book, scheme, now, kind = 'all') {
  const at = scheme.c >= C_INFINITE ? 1 : scheme.c;
  let left = 0, due = 0, unseen = 0;
  for (const w of book.words) {
    if (!w.ja || (kind !== 'all' && isPhrase(w) !== (kind === 'phrase'))) continue;
    const s = scoreOf(book, w, scheme, now);
    if (!s.seen) unseen++;
    else {
      if (/** @type {number} */ (s.x) >= 1) due++;
      if (/** @type {number} */ (s.x) >= at) left++;
    }
  }
  return { left, due, unseen };
}

/**
 * 回答ログに残す P(設計書 §3.5)。優先度の順なら小数 4 桁に丸めた P、枠から出したら枠の名前。
 * @param {Pick} p
 * @returns {number | string}
 */
export function loggedP(p) {
  if (p.via !== 'score') return p.via;
  const P = /** @type {number} */ (p.item.P);
  return Number.isFinite(P) ? Math.round(P * 1e4) / 1e4 : P;
}
