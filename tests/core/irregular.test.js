// 不規則変化の判定(新LP版 T-5.17。core/irregular.js)と、強調の色の宣言(index.html の --irr-<鍵>)。
// 画面での強調は tests/e2e/irregular.spec.js が見る。規則は Docs/26_Languages.md §4。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markedFormParts } from '../../core/irregular.js';
import { formParts, readForms } from '../../core/inflection.js';

/** @typedef {import('../../core/word.js').Word} Word */

/**
 * 語を 1 行に書き表す。[ ] = 不規則な形、( ) = 規則形と違う文字、{ } = 完了の ist。
 * @param {Partial<Word>} w
 */
const show = (w) => markedFormParts(w).map((p) => p.spans.map((s) => {
  if (s.mark === 'sein') return `{${s.text}}`;
  if (s.mark !== 'irregular') return s.text;
  const letters = [...s.text].map((c, i) => (s.changed?.[i] ? `(${c})` : c)).join('').replaceAll(')(', '');
  return `[${letters}]`;
}).join('')).join(', ');

/** @param {string} en @param {string} forms @param {string} [pos] */
const word = (en, forms, pos = '動') => ({ en, pos, ...readForms(forms, { noun: false }).fields });
/** @param {[string, string][]} list @param {string} [pos] */
const same = (list, pos) => {
  for (const [en, forms] of list) assert.equal(show(word(en, forms, pos)), forms.replace(/\bist (?=\S+$)/, '{ist} '), en);
};

test('規則動詞の形は強調しない(e を挟む語・ge- の付かない語・分離動詞・再帰動詞・句)', () => {
  same([
    ['machen', 'macht, machte, hat gemacht'], ['arbeiten', 'arbeitet, arbeitete, hat gearbeitet'],
    ['öffnen', 'öffnet, öffnete, hat geöffnet'], ['zeichnen', 'zeichnet, zeichnete, hat gezeichnet'], ['atmen', 'atmet, atmete, hat geatmet'],
    ['lernen', 'lernt, lernte, hat gelernt'], ['wohnen', 'wohnt, wohnte, hat gewohnt'], ['kämmen', 'kämmt, kämmte, hat gekämmt'],
    ['sammeln', 'sammelt, sammelte, hat gesammelt'], ['wandern', 'wandert, wanderte, ist gewandert'], ['reisen', 'reist, reiste, ist gereist'],
    ['knien', 'kniet, kniete, hat gekniet'], ['befreien', 'befreit, befreite, hat befreit'], ['heizen', 'heizt, heizte, hat geheizt'],
    ['studieren', 'studiert, studierte, hat studiert'], ['besuchen', 'besucht, besuchte, hat besucht'], ['gehören', 'gehört, gehörte, hat gehört'],
    ['einkaufen', 'kauft ein, kaufte ein, hat eingekauft'], ['vorbereiten', 'bereitet vor, bereitete vor, hat vorbereitet'],
    ['kennenlernen', 'lernt kennen, lernte kennen, hat kennengelernt'], ['übersetzen', 'übersetzt, übersetzte, hat übersetzt'],
    ['sich freuen', 'freut sich, freute sich, hat sich gefreut'], ['sich vorstellen', 'stellt sich vor, stellte sich vor, hat sich vorgestellt'],
    ['Klavier spielen', 'spielt Klavier, spielte Klavier, hat Klavier gespielt'],
  ]);
});

test('不規則な形だけを、規則形と違う文字とともに強調する', () => {
  for (const [en, forms, want] of /** @type {const} */ ([
    ['fahren', 'fährt, fuhr, ist gefahren', '[f(ä)hrt], [f(u)hr], {ist} [gefahr(en)]'],
    ['sprechen', 'spricht, sprach, hat gesprochen', '[spr(i)cht], [spr(a)ch], hat [gespr(o)ch(en)]'],
    ['bringen', 'bringt, brachte, hat gebracht', 'bringt, [br(ach)te], hat [gebr(ach)t]'],
    ['ankommen', 'kommt an, kam an, ist angekommen', 'kommt an, [k(a)m an], {ist} [angekomm(en)]'],
    ['anziehen', 'zieht an, zog an, hat angezogen', 'zieht an, [z(og) an], hat [angez(ogen)]'],
    ['sein', 'ist, war, ist gewesen', '[(ist)], [(war)], {ist} [(gewesen)]'],
    ['haben', 'hat, hatte, hat gehabt', '[(hat)], [ha(t)te], hat gehabt'],
    ['werden', 'wird, wurde, ist geworden', '[w(i)rd], [w(u)rde], {ist} [gew(o)rd(en)]'],
    ['nehmen', 'nimmt, nahm, hat genommen', '[n(im)mt], [n(a)hm], hat [gen(ommen)]'],
    ['verstehen', 'versteht, verstand, hat verstanden', 'versteht, [verst(and)], hat [verst(anden)]'],
    ['sich waschen', 'wäscht sich, wusch sich, hat sich gewaschen', '[w(ä)scht] sich, [w(u)sch] sich, hat sich [gewasch(en)]'],
    ['sich anziehen', 'zieht sich an, zog sich an, hat sich angezogen', 'zieht sich an, [z(og)] sich an, hat sich [angez(ogen)]'],
    ['Angst haben', 'hat Angst, hatte Angst, hat Angst gehabt', '[(hat)] Angst, [ha(t)te] Angst, hat Angst gehabt'],
  ])) assert.equal(show(word(en, forms)), want, en);
});

test('比較級・最上級: 変音と別の語幹は不規則、e の脱落と -sten / -esten のゆれは規則どおり', () => {
  same([
    ['klein', 'kleiner, am kleinsten'], ['teuer', 'teurer, am teuersten'], ['dunkel', 'dunkler, am dunkelsten'], ['leise', 'leiser, am leisesten'],
    ['neu', 'neuer, am neuesten'], ['neu', 'neuer, am neusten'], ['interessant', 'interessanter, am interessantesten'], ['typisch', 'typischer, am typischsten'],
  ], '形');
  for (const [en, forms, want] of /** @type {const} */ ([
    ['groß', 'größer, am größten', '[gr(ö)ßer], am [gr(ö)ßten]'], ['alt', 'älter, am ältesten', '[(ä)lter], am [(ä)ltesten]'],
    ['gut', 'besser, am besten', '[(besser)], am [(besten)]'], ['hoch', 'höher, am höchsten', '[h(ö)her], am [h(ö)chsten]'],
    ['nah', 'näher, am nächsten', '[n(ä)her], am [n(äc)hsten]'],
  ])) assert.equal(show(word(en, forms, '形')), want, en);
});

test('別形は「/」で分けて比べ、完了の助動詞が hat/ist なら ist だけに印を付ける', () => {
  assert.equal(show(word('senden', 'sendet, sandte/sendete, hat gesandt/gesendet')), 'sendet, [s(a)ndte]/sendete, hat [ges(a)ndt]/gesendet');
  assert.equal(show(word('schwimmen', 'schwimmt, schwamm, hat/ist geschwommen')), 'schwimmt, [schw(a)mm], hat/{ist} [geschw(o)mm(en)]');
});

test('色の鍵: 動詞の形は動詞、比較級・最上級は形容詞か副詞の色', () => {
  const colors = (/** @type {Partial<Word>} */ w) => [...new Set(markedFormParts(w).map((p) => p.color))];
  assert.deepEqual(colors(word('fahren', 'fährt, fuhr, ist gefahren')), ['v']);
  assert.deepEqual(colors(word('groß', 'größer, am größten', '形')), ['adj']);
  assert.deepEqual(colors(word('gern', 'lieber, am liebsten', '副')), ['adv']);
  assert.deepEqual(colors(word('schnell', 'schneller, am schnellsten', '形/副')), ['adj']);
});

test('判定できない書き方・欄の欠けた語・名詞・変化の無い語は、強調せずに文字をそのまま残す', () => {
  // 見出し語が不定形で終わらない、過去分詞だけ(分離動詞か判らない)、語の数が合わない
  assert.equal(show(word('sich freuen (auf)', 'freut sich, freute sich, hat sich gefreut')), 'freut sich, freute sich, hat sich gefreut');
  assert.equal(show({ en: 'einkaufen', pos: '動', pp: 'eingekauft' }), 'eingekauft');
  assert.equal(show(word('gehen', 'geht mal so, ging, ist gegangen')).split(', ')[0], 'geht mal so');
  assert.equal(show({ en: 'Hund', pos: '名', gender: 'm', plural: 'Hunde' }), 'die Hunde');
  assert.deepEqual(markedFormParts({ en: 'run', pos: '動' }), []);
  // 強調の有無によらず、つなぐと formParts の形に戻る(文字を落とさない)
  for (const w of [word('sich anziehen', 'zieht sich an, zog sich an, hat sich angezogen'), word('senden', 'sendet, sandte/sendete, hat/ist gesandt/gesendet'),
    word('gut', 'besser, am besten', '形'), { en: 'Rat', pos: '名', gender: 'm', plural: '-' }]) {
    assert.deepEqual(markedFormParts(w).map((p) => ({ form: p.spans.map((s) => s.text).join(''), label: p.label })), formParts(w));
    for (const s of markedFormParts(w).flatMap((p) => p.spans)) if (s.mark === 'irregular') assert.equal(s.changed?.length, [...s.text].length);
  }
});

// --- 色の値の宣言(index.html) -----------------------------------------------------

const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const DARK_AT = HTML.indexOf('@media (prefers-color-scheme: dark)');
const LIGHT = HTML.slice(HTML.indexOf(':root{'), DARK_AT);
const DARK = HTML.slice(DARK_AT, HTML.indexOf('*{box-sizing'));
const KEYS = ['v', 'adj', 'adv', 'sein'];

/** @param {string} decl @param {string} name @returns {string} #rrggbb(var(…) は 1 段ずつたどる) */
function value(decl, name) {
  const v = new RegExp(`${name}:([^;}]+)`).exec(decl)?.[1] ?? '';
  const ref = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
  if (ref) return value(decl, ref);
  return /^#[0-9a-f]{3}$/.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}` : v;
}
/** @param {string} a @param {string} b WCAG のコントラスト比 */
function contrast(a, b) {
  const [hi, lo] = [a, b].map((h) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  }).sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** @param {string} light @param {string} dark @returns {string[]} */
function problems(light, dark) {
  const out = [];
  for (const [theme, decl] of /** @type {const} */ ([['light', light], ['dark', dark]])) {
    const card = value(decl, '--card');
    const ink = value(decl, '--ink');
    for (const k of KEYS) {
      const fg = value(decl, `--irr-${k}`);
      const bg = value(decl, `--irr-${k}-bg`);
      if (!/^#[0-9a-f]{6}$/.test(fg) || !/^#[0-9a-f]{6}$/.test(bg)) { out.push(`${theme} ${k} が無い`); continue; }
      if (contrast(fg, bg) < 4.5) out.push(`${theme} ${k} の違う文字が読みにくい`);
      if (contrast(ink, bg) < 4.5) out.push(`${theme} ${k} の本文の色の文字が読みにくい`);
      if (contrast(card, fg) < 4.5) out.push(`${theme} ${k} の印の文字が読みにくい`);
      // 暗いテーマで品詞の印の地をそのまま使うと 1.07〜1.15 で、地が見えなかった(2026-12-27 の本人の指摘)
      if (theme === 'dark' && contrast(bg, card) < 1.5) out.push(`${theme} ${k} の地がカードと見分けにくい`);
    }
  }
  return out;
}

test('強調の色: 明暗とも値があり、文字のコントラスト比が 4.5 以上、暗いテーマの地はカードと見分けられる', () => {
  assert.deepEqual(problems(LIGHT, DARK), []);
  for (const k of KEYS) assert.ok(HTML.includes(`.irr-${k}{`), `.irr-${k}`);
});

test('陽性対照: 色を消す・暗いテーマの地を品詞の印の地に戻すと、それぞれ出る', () => {
  assert.deepEqual(problems(LIGHT, DARK.replace(/--irr-adj:[^;}]+/, '')), ['dark adj が無い']);
  assert.deepEqual(problems(LIGHT, DARK.replace(/--irr-v-bg:[^;}]+/, '--irr-v-bg:var(--pos-v-bg)')), ['dark v の地がカードと見分けにくい']);
});
