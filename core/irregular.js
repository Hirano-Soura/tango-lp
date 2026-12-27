// 不規則変化の判定(新LP版 T-5.17)。不定形・原級から規則どおりの形を作り、変化の欄の形と比べる。ブラウザの API に触れない(INV-6)。
// 語に「不規則」の項目は持たせない。変化の項目(pres3・past・pp・comp・sup)を持つ語だけが対象で、言語の ID は見ない(LC-2)。
// 名詞の複数形は対象外。規則は Docs/26_Languages.md §4、見た目は Docs/23_Screens.md §5。
import { formParts, FORM_LABEL } from './inflection.js';
import { posColorKeys } from './word.js';

/** @typedef {import('./word.js').Word} Word */
/** @typedef {'pres3' | 'past' | 'pp' | 'comp' | 'sup'} FormKey */

/**
 * 形の文字列の一部分。mark の無い部分はそのまま出す。
 * - irregular: 不規則な形。changed は、規則どおりの形と違う文字かを文字ごとに持つ(長さは text と同じ)
 * - sein: 完了の助動詞の ist(過去分詞が規則どおりかとは別に付く)
 * @typedef {{ text: string, mark?: 'irregular' | 'sein', changed?: boolean[] }} FormSpan
 */

/**
 * 変化の行の 1 つの形に、強調する部分を添えたもの。
 * color は不規則な形の色の鍵(品詞の色と同じ鍵。core/word.js の POS_COLOR_KEYS)。
 * @typedef {{ form: string, label: string, color: string, spans: FormSpan[] }} MarkedFormPart
 */

/** 動詞の形の名前 → 項目 */
const VERB_KEYS = /** @type {Record<string, FormKey>} */ ({ [FORM_LABEL.pres3]: 'pres3', [FORM_LABEL.past]: 'past', [FORM_LABEL.perfect]: 'pp' });
/** 形容詞・副詞の形の名前 → 項目 */
const GRADE_KEYS = /** @type {Record<string, FormKey>} */ ({ [FORM_LABEL.comp]: 'comp', [FORM_LABEL.sup]: 'sup' });

/** 過去分詞に ge- が付かない前つづり */
const INSEPARABLE = /^(be|ge|emp|ent|er|ver|zer|miss)/;

/**
 * 規則動詞(弱変化)の形。どれかと一致すれば規則どおり。
 * 語幹が -t・-d や「子音 + m・n」で終わる語は e を挟む(arbeitet・öffnet)。
 * @param {string} inf 不定形(分離の前つづりを除いたもの)
 * @param {FormKey} key
 * @param {string} particle 分離の前つづり(無ければ空)
 * @returns {string[]}
 */
function regularVerb(inf, key, particle) {
  // knien の語幹は knie(kniet)。それ以外は -en・-n を落とす
  const stem = inf.replace(/e?n$/, '').replace(/([^aeiouäöü])i$/, '$1ie');
  const e = /[td]$|(?:ch|[^aeiouäöüylrhmn])[mn]$/.test(stem) ? 'e' : '';
  const tail = particle ? ` ${particle}` : '';
  if (key === 'pres3') return [`${stem}${e}t${tail}`];
  if (key === 'past') return [`${stem}${e}te${tail}`];
  const withGe = `${particle}ge${stem}${e}t`;
  const bare = `${particle}${stem}${e}t`;
  return INSEPARABLE.test(inf) || /ieren$/.test(inf) ? [bare, withGe] : [withGe, bare];
}

/**
 * 規則どおりの比較級・最上級(am を除く)。-el・-er の e が落ちる形(teurer)と、-sten / -esten のゆれは規則に入れる。
 * 変音(größer)は入れないので、不規則になる。
 * @param {string} base 原級
 * @param {FormKey} key
 * @returns {string[]}
 */
function regularGrade(base, key) {
  const stem = base.replace(/e$/, '');
  return key === 'comp'
    ? [`${stem}er`, `${stem.replace(/e([lr])$/, '$1')}er`]
    : [`${base}sten`, `${stem}esten`];
}

/**
 * 1 つの規則形と比べ、違う文字に印を付ける(最長共通部分列に入らない文字)。
 * 半分以上が違う形と、文字が減っただけの形(hat)は、全体を違うとみなす。
 * @param {string} form
 * @param {string} regular
 * @returns {boolean[]}
 */
function diff(form, regular) {
  const f = [...form];
  const r = [...regular];
  const len = Array.from({ length: f.length + 1 }, () => /** @type {number[]} */ (new Array(r.length + 1).fill(0)));
  for (let i = f.length - 1; i >= 0; i--) {
    for (let k = r.length - 1; k >= 0; k--) len[i][k] = f[i] === r[k] ? len[i + 1][k + 1] + 1 : Math.max(len[i + 1][k], len[i][k + 1]);
  }
  const out = f.map(() => true);
  for (let i = 0, k = 0; i < f.length && k < r.length;) {
    if (f[i] === r[k]) { out[i] = false; i++; k++; } else if (len[i + 1][k] >= len[i][k + 1]) i++; else k++;
  }
  // 過去分詞の語尾 -en(規則形は -t)は、e が偶然一致しても 2 文字まとめて扱う
  if (/en$/.test(form) && /t$/.test(regular)) out[f.length - 1] = out[f.length - 2] = true;
  return out.some(Boolean) && len[0][0] * 2 >= f.length ? out : f.map(() => true);
}

/**
 * 規則形と違う文字。いちばん近い規則形と比べる。
 * 語幹の頭の子音から違う形(sein の war・gut の besser)は別の語幹なので、全体を違うとみなす。
 * @param {string} form
 * @param {string[]} regulars
 * @param {string} base 不定形(分離の前つづりを除いたもの)か原級
 * @param {string} particle
 * @returns {boolean[]}
 */
function changedLetters(form, regulars, base, particle) {
  const rest = particle && form.startsWith(particle) ? form.slice(particle.length) : form;
  const head = rest.replace(/^ge(?=.{3})/, '')[0];
  if (/^[^aeiouäöü]/.test(base) && head !== base[0] && rest[0] !== base[0]) return [...form].map(() => true);
  const count = (/** @type {boolean[]} */ d) => d.filter(Boolean).length;
  return regulars.map((r) => diff(form, r)).reduce((a, b) => (count(b) < count(a) ? b : a));
}

/**
 * 形の文字列を、強調する部分としない部分に分ける。
 * @param {string} text 形の全体
 * @param {number} at 比べる 1 語の位置
 * @param {string} word 比べる 1 語(「wandte/wendete」のような別形は「/」で分けて、それぞれ比べる)
 * @param {string} tail 1 語のすぐ後ろに続く分離の前つづり(「 an」。無ければ空)。別形が無ければ、まとめて強調する
 * @param {(form: string) => boolean[] | undefined} judge 不規則なら違う文字、規則どおりなら undefined
 * @returns {FormSpan[]}
 */
function split(text, at, word, tail, judge) {
  /** @type {FormSpan[]} */
  const out = [];
  const plain = (/** @type {string} */ s) => { if (s) out.push({ text: s }); };
  plain(text.slice(0, at));
  const alts = word.split('/');
  const joined = alts.length === 1 ? tail : '';
  alts.forEach((alt, i) => {
    if (i) plain('/');
    const changed = judge(alt);
    if (changed) out.push({ text: alt + joined, mark: 'irregular', changed: changed.slice(0, [...alt + joined].length) });
    else plain(alt + joined);
  });
  plain(text.slice(at + word.length + joined.length));
  return out;
}

/**
 * 動詞の 1 つの形。判定できない書き方(見出し語が不定形で終わらない・語の数が合わない)なら、強調せずにそのまま返す。
 * @param {Partial<Word>} w
 * @param {FormKey} key
 * @param {string} text
 * @returns {FormSpan[]}
 */
function verbSpans(w, key, text) {
  const others = (w.en ?? '').split(' ');
  const verb = others.pop() ?? '';
  // 句の見出し語(Angst haben)の動詞でない語と、再帰代名詞は比べない
  const own = (/** @type {string} */ s) => [...s.matchAll(/\S+/g)].map((m) => ({ t: m[0], at: m.index }))
    .filter(({ t }) => t !== 'sich' && !others.includes(t));
  const finite = w.pres3 || w.past;
  if (!finite || !/n$/.test(verb)) return [{ text }];
  // 分離動詞は 3単現・過去が「kommt an」の形になる。前つづりを除いた動詞(kommen)で比べる
  const second = own(finite)[1]?.t ?? '';
  const particle = second && verb.startsWith(second) ? second : '';
  const toks = own(text);
  if (!toks.length || toks.length > 2 || (toks[1] && toks[1].t !== particle)) return [{ text }];
  const inf = verb.slice(particle.length);
  const regulars = regularVerb(inf, key, particle);
  const after = toks[1] ? ` ${particle}` : '';
  const adjacent = text.startsWith(after, toks[0].at + toks[0].t.length) ? after : '';
  return split(text, toks[0].at, toks[0].t, adjacent, (alt) => {
    const form = alt + after;
    return regulars.includes(form) ? undefined : changedLetters(form, regulars, inf, particle);
  });
}

/**
 * 比較級・最上級の 1 つの形。最上級の am は比べない。1 語でない書き方なら、強調せずにそのまま返す。
 * @param {Partial<Word>} w
 * @param {FormKey} key
 * @param {string} text
 * @returns {FormSpan[]}
 */
function gradeSpans(w, key, text) {
  const base = w.en ?? '';
  const m = /^(am )?(\p{L}\S*)$/u.exec(text);
  if (!m || !base || /\s/.test(base)) return [{ text }];
  const regulars = regularGrade(base, key);
  return split(text, (m[1] ?? '').length, m[2], '', (form) => (regulars.includes(form) ? undefined : changedLetters(form, regulars, base, '')));
}

/**
 * 完了の助動詞(「ist 」「hat/ist 」。後ろの空白を含む)。sein の側(ist)だけに印を付ける。
 * @param {string} aux
 * @returns {FormSpan[]}
 */
function auxSpans(aux) {
  const at = aux.indexOf('ist');
  if (at < 0) return aux ? [{ text: aux }] : [];
  return [{ text: aux.slice(0, at) }, { text: 'ist', mark: /** @type {const} */ ('sein') }, { text: aux.slice(at + 3) }].filter((s) => s.text);
}

/**
 * 変化の行に並べる形(formParts と同じ並び)に、強調する部分を添える。spans の text をつなぐと form になる。
 * 動詞の形は動詞の色、比較級・最上級は語の品詞の色(形容詞。副詞だけの語は副詞)。
 * @param {Partial<Word>} w
 * @returns {MarkedFormPart[]}
 */
export function markedFormParts(w) {
  const grade = posColorKeys(w).find((k) => k === 'adj' || k === 'adv') ?? 'adj';
  return formParts(w).map((p) => {
    const verb = VERB_KEYS[p.label];
    if (verb) {
      const aux = verb === 'pp' ? p.form.slice(0, p.form.length - (w.pp ?? '').length) : '';
      return { ...p, color: 'v', spans: [...auxSpans(aux), ...verbSpans(w, verb, p.form.slice(aux.length))] };
    }
    const key = GRADE_KEYS[p.label];
    return { ...p, color: grade, spans: key ? gradeSpans(w, key, p.form) : [{ text: p.form }] };
  });
}
