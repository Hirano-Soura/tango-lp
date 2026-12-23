// 品詞の色(新LP版 T-5.11)。品詞 → 色の鍵の対応(core/word.js の posColorParts / posColorKeys)と、
// 色の値の宣言(index.html の CSS 変数 --pos-<鍵> と印の class k-<鍵>)が全ての鍵に揃っていることを見る。
// 画面の帯と印は tests/e2e/posColor.spec.js が見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POS_NAMES, POS_COLOR_KEYS, POS_COLOR_NONE, posColorParts, posColorKeys } from '../../core/word.js';
import { GENDER_VALUES } from '../../core/inflection.js';

const ALL_KEYS = [...Object.values(POS_COLOR_KEYS), POS_COLOR_NONE];

test('全ての品詞の略号に、別々の色の鍵がある', () => {
  assert.deepEqual(Object.keys(POS_COLOR_KEYS).sort(), Object.keys(POS_NAMES).sort());
  assert.equal(new Set(Object.values(POS_COLOR_KEYS)).size, Object.keys(POS_NAMES).length);
  assert.ok(!Object.values(POS_COLOR_KEYS).includes(POS_COLOR_NONE));
});

test('品詞の部分ごとに色の鍵を引く(複数の品詞・句・品詞なし)', () => {
  assert.deepEqual(posColorParts({ pos: '名' }), [{ label: '名', key: 'n' }]);
  assert.deepEqual(posColorParts({ pos: '形/副' }), [{ label: '形', key: 'adj' }, { label: '副', key: 'adv' }]);
  assert.deepEqual(posColorKeys({ pos: '動/名' }), ['v', 'n']);
  // 句は元の品詞の色。「句表現」の印は画面が別に出す
  assert.deepEqual(posColorParts({ pos: '副詞句', kind: 'phrase' }), [{ label: '副詞句', key: 'adv' }]);
  assert.deepEqual(posColorKeys({ pos: '前置詞句', kind: 'phrase' }), ['prep']);
  assert.deepEqual(posColorKeys({ pos: '代名詞句', kind: 'phrase' }), ['pron']);
  assert.deepEqual(posColorKeys({ pos: '形容詞句', kind: 'phrase' }), ['adj']);
  // 品詞なし・元の品詞が判らない句は無彩色
  assert.deepEqual(posColorParts({ pos: '' }), [{ label: '', key: 'none' }]);
  assert.deepEqual(posColorParts({ kind: 'phrase' }), [{ label: '', key: 'none' }]);
  assert.deepEqual(posColorKeys({ pos: '句' }), ['none']);
  // 品詞の括弧書き(自他・格支配)は色に関係しない
  assert.deepEqual(posColorKeys({ pos: '動(他)' }), ['v']);
  // 同じ品詞が重なっても帯は 1 色
  assert.deepEqual(posColorKeys({ pos: '名/名' }), ['n']);
});

// --- 色の値の宣言(index.html) -----------------------------------------------------

const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const STYLE = HTML.slice(HTML.indexOf('<style>'), HTML.indexOf('</style>'));

/**
 * 最初に見つかった `head` に続く { … } の中身(入れ子の括弧を数える)。
 * @param {string} text
 * @param {string} head
 */
function block(text, head) {
  const i = text.indexOf(head);
  assert.ok(i >= 0, `${head} がありません`);
  let depth = 0;
  for (let j = text.indexOf('{', i); j < text.length; j++) {
    if (text[j] === '{') depth++;
    if (text[j] === '}' && --depth === 0) return text.slice(text.indexOf('{', i) + 1, j);
  }
  throw new Error(`${head} の括弧が閉じていません`);
}

/**
 * 明るいテーマ(最初の :root)と暗いテーマ(prefers-color-scheme: dark の中の :root)の宣言。
 * @param {string} style
 */
function themes(style) {
  const dark = block(block(style, '@media (prefers-color-scheme: dark)'), ':root');
  return { light: block(style, ':root'), dark };
}

/**
 * 全ての鍵について、宣言の抜けを並べる。
 * @param {string} style
 */
function missing(style) {
  const { light, dark } = themes(style);
  const out = [];
  for (const k of ALL_KEYS) {
    for (const v of [`--pos-${k}:`, `--pos-${k}-bg:`, `--pos-${k}-fg:`]) {
      if (!light.includes(v)) out.push(`明るい ${v}`);
      // 品詞なしは --line・--sub を引くので、暗いテーマでは宣言しなくてよい
      if (k !== POS_COLOR_NONE && !dark.includes(v)) out.push(`暗い ${v}`);
    }
    if (!style.includes(`.k-${k}{`)) out.push(`.k-${k}`);
  }
  return out;
}

test('全ての色の鍵に、明るいテーマと暗いテーマの色の値(帯・印の地・印の文字)と印の class がある', () => {
  assert.deepEqual(missing(STYLE), []);
});

test('陽性対照: 暗いテーマの 1 つ・印の class の 1 つを消すと、抜けとして出る', () => {
  const { dark } = themes(STYLE);
  const oneDark = dark.match(/--pos-v:[^;]+;/)?.[0];
  assert.ok(oneDark);
  assert.deepEqual(missing(STYLE.replace(dark, dark.replace(oneDark, ''))), ['暗い --pos-v:']);
  assert.deepEqual(missing(STYLE.replace('.k-adv{', '.k-adverb{')), ['.k-adv']);
});

// --- 名詞の性の色(T-5.16。見出し語の塗り分け) -----------------------------------------

/**
 * 1 つのテーマの宣言から、色の変数の値(#rgb か #rrggbb)を 0〜255 の 3 つの数で読む。
 * @param {string} decl
 * @param {string} name
 * @returns {number[] | null}
 */
function hexOf(decl, name) {
  const h = new RegExp(`${name}:#([0-9a-f]{3}|[0-9a-f]{6})(?![0-9a-f])`).exec(decl)?.[1];
  if (!h) return null;
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

/**
 * WCAG のコントラスト比。
 * @param {number[]} a
 * @param {number[]} b
 */
function contrast(a, b) {
  const lum = (/** @type {number[]} */ c) => {
    const [r, g, bl] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * 性の色の宣言の抜けと、読みにくい組(コントラスト比 4.5 未満)を並べる。
 * 冠詞の側はカードの地の色(--card)の文字、名詞の側は本文の色(--ink)の文字。
 * @param {string} style
 */
function genderProblems(style) {
  const out = [];
  for (const [theme, decl] of Object.entries(themes(style))) {
    for (const g of GENDER_VALUES) {
      for (const [name, text] of [[`--gen-${g}`, '--card'], [`--gen-${g}-bg`, '--ink']]) {
        const bg = hexOf(decl, name);
        const fg = hexOf(decl, text);
        assert.ok(fg, `${theme} ${text} を読めません`);
        if (!bg) out.push(`${theme} ${name} が無い`);
        else if (contrast(bg, fg) < 4.5) out.push(`${theme} ${name} が読みにくい`);
      }
    }
  }
  for (const g of GENDER_VALUES) if (!style.includes(`.gen-${g}{`)) out.push(`.gen-${g} が無い`);
  return out;
}

test('全ての性に、明るいテーマと暗いテーマの色の値(冠詞の側・名詞の側)と class があり、文字のコントラスト比が 4.5 以上', () => {
  assert.deepEqual(genderProblems(STYLE), []);
});

test('陽性対照: 性の色の 1 つを消す・薄くする・class を消すと、それぞれ出る', () => {
  const { light, dark } = themes(STYLE);
  assert.deepEqual(genderProblems(STYLE.replace(dark, dark.replace(/--gen-n:[^;]+;/, ''))), ['dark --gen-n が無い']);
  assert.deepEqual(genderProblems(STYLE.replace(light, light.replace(/--gen-f:[^;]+;/, '--gen-f:#fca5a5;'))), ['light --gen-f が読みにくい']);
  assert.deepEqual(genderProblems(STYLE.replace('.gen-pl{', '.gen-x{')), ['.gen-pl が無い']);
});
