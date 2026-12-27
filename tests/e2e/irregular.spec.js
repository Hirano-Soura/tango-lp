// 不規則変化の強調(新LP版 T-5.17)を画面で通す。どの形が不規則かの判定と色のコントラスト比は tests/core/irregular.test.js が見る。
// ここでは、不規則な形・違う文字・形の名前・完了の ist が宣言した色になり、規則どおりの形・複数形・英語には付かないことを、
// 確認表・単語帳・学習の画面と明暗のテーマで見る。
import { test, expect } from '@playwright/test';
import { tab, fits, openAddFolds } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

const LINES = [
  'machen | 動(4格) | | macht, machte, hat gemacht | する',
  'fahren | 動(自) | | fährt, fuhr, ist gefahren | 行く',
  'reisen | 動(自) | | reist, reiste, ist gereist | 旅行する',
  'ankommen | 動(自) | | kommt an, kam an, ist angekommen | 到着する',
  'groß | 形 | | größer, am größten | 大きい',
  'gern | 副 | | lieber, am liebsten | 好んで',
  'Hund | 名 | der | Hunde | 犬',
];
/** 見出し語 → [不規則な形, 規則形と違う文字, 印になる形の名前, 色の鍵, 完了の ist があるか] */
const WANT = /** @type {Record<string, [string[], string[], string[], string, boolean]>} */ ({
  machen: [[], [], [], 'v', false],
  fahren: [['fährt', 'fuhr', 'gefahren'], ['ä', 'u', 'en'], ['3単現', '過去', '完了'], 'v', true],
  reisen: [[], [], ['完了'], 'sein', true],
  ankommen: [['kam an', 'angekommen'], ['a', 'en'], ['過去', '完了'], 'v', true],
  groß: [['größer', 'größten'], ['ö', 'ö'], ['比較級', '最上級'], 'adj', false],
  gern: [['lieber', 'liebsten'], ['lieber', 'liebsten'], ['比較級', '最上級'], 'adv', false],
  Hund: [[], [], [], 'v', false],
});

/** @param {Page} page 確認表まで進める */
async function plan(page) {
  await page.goto('/?lang=de');
  await openAddFolds(page);
  await page.getByLabel('貼り付ける内容').fill(LINES.join('\n'));
  await page.getByRole('button', { name: '確認表を作る' }).click();
}

/** @param {Page} page @param {string} name 色の変数の、今のテーマでの値 */
const color = (page, name) => page.evaluate((v) => {
  const i = document.createElement('i');
  i.style.color = `var(${v})`;
  document.body.append(i);
  const c = getComputedStyle(i).color;
  i.remove();
  return c;
}, name);
/** @param {Locator} l @param {'color' | 'backgroundColor'} prop */
const css = (l, prop) => l.evaluateAll((els, p) => [...new Set(els.map((e) => getComputedStyle(e)[p]))], prop);

/** @param {Page} page @param {Locator} box 語の枠 @param {string} en */
async function expectWord(page, box, en) {
  const [forms, letters, names, key, sein] = WANT[en];
  const form = box.locator('.forms-row .ir:not(.irr-sein)');
  await expect(form, en).toHaveText(forms);
  await expect(form.locator('.ch'), en).toHaveText(letters);
  const mark = box.locator('.forms-row .irr small');
  await expect(mark, en).toHaveText(names);
  if (forms.length) {
    expect(await css(form, 'backgroundColor'), `${en} の地`).toEqual([await color(page, `--irr-${key}-bg`)]);
    expect(await css(form, 'color'), `${en} の変わらない文字`).toEqual([await color(page, '--ink')]);
    expect(await css(form.locator('.ch'), 'color'), `${en} の違う文字`).toEqual([await color(page, `--irr-${key}`)]);
  }
  if (names.length) expect(await css(mark, 'backgroundColor'), `${en} の形の名前`).toEqual([await color(page, `--irr-${key}`)]);
  const ist = box.locator('.forms-row .ir.irr-sein');
  await expect(ist, en).toHaveText(sein ? ['ist'] : []);
  if (sein) {
    expect(await css(ist, 'backgroundColor'), `${en} の ist の地`).toEqual([await color(page, '--irr-sein-bg')]);
    expect(await css(ist.locator('.ch'), 'color'), `${en} の ist`).toEqual([await color(page, '--irr-sein')]);
  }
}

test('確認表と単語帳: 不規則な形と ist だけが強調され、規則どおりの形と複数形には付かない。暗いテーマでも同じ', async ({ page }) => {
  await plan(page);
  const row = (/** @type {string} */ sel, /** @type {string} */ en) => page.locator(sel, { has: page.locator('.en', { hasText: en }) });
  await expect(page.locator('#plan li.prow')).toHaveCount(LINES.length);
  await expectWord(page, row('#plan li.prow', 'fahren'), 'fahren');
  await page.getByRole('button', { name: '確定して取り込む' }).click();
  await expect(page.locator('#toast')).toContainText(`追加 ${LINES.length} 語`);
  await tab(page, '単語帳').click();
  for (const scheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const en of Object.keys(WANT)) await expectWord(page, row('li.word', en), en);
    await fits(page, `単語帳(${scheme})`);
  }
  // 形の文字は落とさない
  await expect(row('li.word', 'ankommen').locator('.fm b')).toHaveText(['kommt an', 'kam an', 'ist angekommen']);
});

test('学習: 問題カードでも強調され、4 択の選択肢には付かない', async ({ page }) => {
  await page.goto('/?lang=de');
  await openAddFolds(page);
  await page.getByLabel('貼り付ける内容').fill(LINES[1]);
  await page.getByRole('button', { name: '確認表を作る' }).click();
  await page.getByRole('button', { name: '確定して取り込む' }).click();
  await tab(page, '学習').click();
  await page.getByRole('button', { name: '始める' }).click();
  await expectWord(page, page.locator('.q'), 'fahren');
  await fits(page, '学習');
  await page.getByRole('button', { name: 'わかる', exact: true }).click();
  await expectWord(page, page.locator('.q'), 'fahren');
  await expect(page.locator('.choices .ir, .choices .irr')).toHaveCount(0);
});
