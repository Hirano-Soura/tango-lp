// 名詞の性の塗り分け(新LP版 T-5.16)を画面で通す。性ごとの色の値の揃い方とコントラスト比は tests/core/posColor.test.js が見る。
// ここでは、冠詞の側と名詞の側が性の色になり、1 つの枠を隙間なく分けること(折り返しても)、
// 性の無い語と複数形の行には付かないことを、学習・単語帳・記録の画面で見る。
import { test, expect } from '@playwright/test';
import { storedBook, tab, fits, openAddFolds } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

const LONG = 'Geschwindigkeitsbegrenzung';
/** 見出し語 → [性, 冠詞] */
const NOUNS = /** @type {Record<string, [string, string]>} */ ({
  Hund: ['m', 'der'], Katze: ['f', 'die'], Buch: ['n', 'das'], Leute: ['pl', 'die'], [LONG]: ['f', 'die'],
});

/**
 * 1 語の欄でドイツ語の語を足す。
 * @param {Page} page
 * @param {{ en: string, pos: string, gender?: string, forms?: string, ja: string }} w
 */
async function add(page, w) {
  await page.getByLabel('見出し語(ドイツ語)').fill(w.en);
  await page.getByLabel('品詞').fill(w.pos);
  if (w.gender) await page.locator('#add-form [name=gender]').selectOption(w.gender);
  await page.getByLabel('変化').fill(w.forms ?? '');
  await page.getByLabel('意味').fill(w.ja);
  await page.getByRole('button', { name: '追加する' }).click();
  await expect(page.locator('#add-msg')).toContainText(`「${w.en}」を追加しました`);
}

/** @param {Page} page */
async function seed(page) {
  await page.goto('/?lang=de');
  await openAddFolds(page);
  await add(page, { en: 'Hund', pos: '名', gender: 'm', forms: 'Hunde', ja: '犬' });
  await add(page, { en: 'Katze', pos: '名', gender: 'f', forms: 'Katzen', ja: '猫' });
  await add(page, { en: 'Buch', pos: '名', gender: 'n', forms: 'Bücher', ja: '本' });
  await add(page, { en: 'Leute', pos: '名', gender: 'pl', ja: '人々' });
  await add(page, { en: LONG, pos: '名', gender: 'f', forms: 'Geschwindigkeitsbegrenzungen', ja: '速度制限' });
  await add(page, { en: 'schnell', pos: '形', ja: '速い' });
  expect((await storedBook(page)).words).toHaveLength(6);
}

/**
 * 塗り分けの 1 つの枠が、その性の色で、冠詞の側が枠の左・上・下に届いていること。
 * @param {Locator} hw
 * @param {string} en
 */
async function expectLabel(hw, en) {
  const [gender, article] = NOUNS[en];
  await expect(hw).toHaveText(`${article} ${en}`);
  const r = await hw.evaluate((el, g) => {
    const art = /** @type {HTMLElement} */ (el.querySelector('.art'));
    const color = (/** @type {string} */ v) => {
      const i = document.createElement('i');
      i.style.color = `var(${v})`;
      document.body.append(i);
      const c = getComputedStyle(i).color;
      i.remove();
      return c;
    };
    const a = art.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return {
      art: getComputedStyle(art).backgroundColor, wantArt: color(`--gen-${g}`),
      noun: getComputedStyle(el).backgroundColor, wantNoun: color(`--gen-${g}-bg`),
      gap: Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.bottom - b.bottom)),
      nounWidth: b.right - a.right, over: el.scrollWidth - el.clientWidth,
    };
  }, gender);
  expect(r.art, `${en} の冠詞の側`).toBe(r.wantArt);
  expect(r.noun, `${en} の名詞の側`).toBe(r.wantNoun);
  expect(r.art).not.toBe(r.noun);
  expect(r.gap, `${en} の冠詞の側と枠の差(px)`).toBeLessThan(1);
  expect(r.nounWidth).toBeGreaterThan(10);
  expect(r.over, `${en} のはみ出し(px)`).toBeLessThanOrEqual(1);
}

test('単語帳: 名詞の見出し語が性の色で塗り分けられ、性の無い語と複数形の行には付かない。暗いテーマでも同じ', async ({ page }) => {
  await seed(page);
  await tab(page, '単語帳').click();
  for (const scheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator('li.word .hw')).toHaveCount(5);
    for (const en of Object.keys(NOUNS)) await expectLabel(page.locator('li.word .hw', { hasText: en }), en);
    await fits(page, `単語帳(${scheme})`);
  }
  await expect(page.locator('li.word', { hasText: 'schnell' }).locator('.hw')).toHaveCount(0);
  // 複数形の冠詞 die は女性ではないので塗らない
  await expect(page.locator('.forms-row .hw, .forms-row .art')).toHaveCount(0);
});

test('学習と記録: 問題の見出し語と記録の表の見出し語が塗り分けられる。4 択の選択肢には付かない', async ({ page }) => {
  await page.goto('/?lang=de');
  await openAddFolds(page);
  await add(page, { en: LONG, pos: '名', gender: 'f', forms: 'Geschwindigkeitsbegrenzungen', ja: '速度制限' });
  await tab(page, '学習').click();
  await page.getByRole('button', { name: '始める' }).click();
  await expectLabel(page.locator('.stem .hw'), LONG);
  await fits(page, '学習');
  await page.getByRole('button', { name: 'わかる', exact: true }).click();
  await expect(page.locator('.choices .hw')).toHaveCount(0);
  await page.getByRole('button', { name: '速度制限', exact: true }).click();
  await expect(page.locator('.fb')).toContainText('正解');
  await tab(page, '記録').click();
  await expectLabel(page.locator('tbody .hw'), LONG);
});

test('英語の単語帳の見出し語には塗り分けが付かない', async ({ page }) => {
  await page.goto('/');
  await openAddFolds(page);
  await page.getByLabel('見出し語(英語)').fill('dog');
  await page.getByLabel('品詞').fill('名');
  await page.getByLabel('意味').fill('犬');
  await page.getByRole('button', { name: '追加する' }).click();
  await tab(page, '単語帳').click();
  await expect(page.locator('li.word .en')).toHaveText('dog');
  await expect(page.locator('.hw')).toHaveCount(0);
});
