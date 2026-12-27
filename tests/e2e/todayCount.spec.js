// 今日の「回答した語」と「回答数」(T-5.18)を画面で通す。数え方の規則は tests/core/todayCount.test.js、
// ほかの言語の読み取りは tests/app/todayCount.test.js が見る。ここでは、見出しの下の行・学習の開始画面・記録タブに同じ数が出て、
// どの言語のページでも合計が同じこと・答えると増えること・日付の変わり目・別のタブの回答・読めない単語帳を見る。
import { test, expect } from '@playwright/test';
import { tab, fits } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../../core/book.js').Book} Book */

const NOON = new Date(2026, 11, 28, 12, 0, 0);
/** @param {number} h @param {number} [day] 端末の時刻での日時 */
const at = (h, day = 28) => new Date(2026, 11, day, h, 0, 0).toISOString();

/**
 * 語と、答えた日時の一覧から単語帳を作る。
 * @param {Record<string, string[]>} m 見出し語 → 答えた日時(古い順)
 * @param {0 | 1} [ok] 正解したか(自己申告も同じ値にする)
 * @returns {Book}
 */
function book(m, ok = 1) {
  /** @type {Book} */
  const b = { words: [], added: {}, records: { hist: {}, self: {}, last: {}, log: {} }, starred: [] };
  for (const [en, ts] of Object.entries(m)) {
    const k = `${en}|副`;
    b.words.push({ en, pos: '副', ja: `${en}の訳` });
    b.added[k] = '2026-12-20';
    if (!ts.length) continue;
    Object.assign(b.records.hist, { [k]: ts.map(() => ok) });
    Object.assign(b.records.self, { [k]: ts.map(() => ok) });
    Object.assign(b.records.last ?? {}, { [k]: ts[ts.length - 1] });
    Object.assign(b.records.log ?? {}, { [k]: ts.map((t) => ({ t, self: ok, hist: ok, scheme: 'G-v2', P: 1 })) });
  }
  return b;
}

/** 英語: 今日 2 語 3 回(昨日の 1 回を除く)。ドイツ語: 今日 1 語 1 回 */
const EN = () => book({ also: [at(9, 27), at(9), at(10)], then: [at(9)], now: [at(9, 27)] });
const DE = () => book({ also: [at(11)], dann: [] });

/** @param {Page} page @param {string} dbLang 置くデータベースの言語 @param {Book} b @param {string} [asLang] 書く形の言語 */
async function put(page, dbLang, b, asLang = dbLang) {
  await page.evaluate(async ([db, as, bk]) => {
    // ブラウザの中で、配信している保存層と言語の宣言を読み込む(helpers.js の seedBook と同じ)
    const storagePath = '/app/storage.js';
    const langPath = '/core/lang.js';
    const { openStorage } = /** @type {typeof import('../../app/storage.js')} */ (await import(storagePath));
    const { LANGS } = /** @type {typeof import('../../core/lang.js')} */ (await import(langPath));
    const s = await openStorage(indexedDB, { name: LANGS[/** @type {string} */ (db)].dbName, lang: LANGS[/** @type {string} */ (as)] });
    await s.save(/** @type {Book} */ (bk));
    s.close();
  }, /** @type {const} */ ([dbLang, asLang, b]));
}

/** @param {Page} page */
async function seed(page) {
  await page.clock.setFixedTime(NOON);
  await page.goto('/');
  await put(page, 'en', EN());
  await put(page, 'de', DE());
}

/** @param {Page} page 見出しの下の行 */
const row = (page) => page.locator('#today-row');
/** @param {number} words @param {number} answers 見出しの下の行の文字(区切りは余白なので、文字としては続く) */
const rowText = (words, answers) => `今日回答した語 ${words} 語回答数 ${answers} 回`;
/** @param {Page} page 学習の開始画面の箱の数 */
const startBoxes = (page) => page.locator('#study-today .sumbox b');
/** @param {Page} page @param {'today' | 'all'} which */
const boxes = (page, which) => page.locator(`#sum-${which} .sumbox b`);

test('英語・ドイツ語・混合のどのページでも、どのタブでも、両方の言語の今日の合計が出る。記録タブは今日とこれまでに分かれる', async ({ page }) => {
  await seed(page);
  for (const lang of ['en', 'de', 'all']) {
    await page.goto(`/?lang=${lang}`);
    for (const name of ['学習', '単語帳', '追加', '記録', '設定', 'Q&A', '通知']) {
      await tab(page, name).click();
      await expect(row(page), `${lang} ${name}`).toHaveText(rowText(3, 4));
    }
    await expect(row(page)).toHaveAttribute('title', '英語とドイツ語の合計');
    await tab(page, '記録').click();
    await expect(page.locator('#sum-today .sumbox span')).toHaveText(['回答した語', '回答数']);
    await expect(boxes(page, 'today'), lang).toHaveText(['3', '4']);
    await expect(page.locator('.sumnote')).toContainText('英語とドイツ語の合計');
    // これまでの集計は、今までどおりそのページの単語帳の分
    await expect(boxes(page, 'all').nth(2), lang).toHaveText({ en: '5', de: '1', all: '6' }[lang] ?? '');
    await fits(page, `記録(${lang})`);
  }
});

test('初めての語に答えると両方が、同じ語にもう一度答えると回答数だけが増える', async ({ page }) => {
  await seed(page);
  await put(page, 'de', book({ dann: [] }));
  await page.goto('/?lang=de&tab=study');
  await expect(row(page)).toHaveText(rowText(2, 3));
  await page.getByLabel('出題する語').selectOption('shuffle');
  await page.getByRole('button', { name: '始める' }).click();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect(row(page)).toHaveText(rowText(3, 4));
  // 「わからない」のあとに選んだものは記録に入らないので、数も増えない
  await page.locator('.choices .choice').first().click();
  await expect(row(page)).toHaveText(rowText(3, 4));
  await page.reload();
  await page.getByLabel('出題する語').selectOption('shuffle');
  await page.getByRole('button', { name: '始める' }).click();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect(row(page)).toHaveText(rowText(3, 5));
});

test('見出しの下の行は、タブの並びの下に 1 行で出る。3 桁でも折り返さず、はみ出さない', async ({ page }, info) => {
  await seed(page);
  const many = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`w${i}`, [at(9), at(10)]]));
  for (const [b, k, n] of /** @type {const} */ ([[DE(), 3, 4], [book(many), 122, 243]])) {
    await put(page, 'de', b);
    await page.goto('/?lang=de&tab=study');
    await expect(row(page)).toHaveText(rowText(k, n));
    const m = await row(page).evaluate((e) => {
      const nav = /** @type {HTMLElement} */ (document.getElementById('tabs'));
      const bottoms = [...e.children].map((c) => c.getBoundingClientRect().bottom);
      return { gap: e.getBoundingClientRect().top - nav.getBoundingClientRect().bottom, spread: Math.max(...bottoms) - Math.min(...bottoms), inHeader: !!e.closest('header') };
    });
    expect(m.inHeader).toBe(true);
    expect(m.gap, `タブの下(${info.project.name})`).toBeGreaterThanOrEqual(0);
    expect(m.spread, `1 行に収まる(${info.project.name} ${k})`).toBeLessThan(8);
    await fits(page, `見出しの下の行(${k})`);
  }
});

test('画面に戻ったとき、別のタブの回答と日付の変わり目が入る。入力中の欄は消えない', async ({ page }) => {
  await seed(page);
  await page.goto('/?lang=en&tab=add');
  await page.locator('#add-panel > summary').click();
  await page.getByLabel('見出し語(英語)').fill('typing');
  await put(page, 'de', book({ also: [at(11)], dann: [at(12)] }));
  await expect(row(page)).toHaveText(rowText(3, 4));
  const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await back();
  await expect(row(page)).toHaveText(rowText(4, 5));
  await expect(page.getByLabel('見出し語(英語)')).toHaveValue('typing');
  // 次の日の 0 時を過ぎると 0 から数える。記録タブの箱も変わる
  await tab(page, '記録').click();
  await expect(boxes(page, 'today')).toHaveText(['4', '5']);
  await page.clock.setFixedTime(new Date(2026, 11, 29, 0, 0, 1));
  await back();
  await expect(row(page)).toHaveText(rowText(0, 0));
  await expect(boxes(page, 'today')).toHaveText(['0', '0']);
  // 学習の開始画面の箱も変わる。解いている途中の問題は描き直さない
  await tab(page, '学習').click();
  await expect(startBoxes(page)).toHaveText(['0', '0', /^\d+$/]);
  await put(page, 'de', book({ also: [new Date(2026, 11, 29, 0, 0, 0).toISOString()] }));
  await back();
  await expect(startBoxes(page)).toHaveText(['1', '1', /^\d+$/]);
  await page.getByRole('button', { name: '始める' }).click();
  await page.locator('.q').evaluate((e) => { e.setAttribute('data-kept', '1'); });
  await put(page, 'de', book({ also: [new Date(2026, 11, 29, 0, 0, 0).toISOString()], dann: [new Date(2026, 11, 29, 0, 0, 1).toISOString()] }));
  await back();
  await expect(row(page)).toHaveText(rowText(2, 2));
  await expect(page.locator('.q[data-kept]')).toHaveCount(1);
});

test('学習の開始画面: 始めるの上に、今日の量と今日の残りを出す。残りはスコア出題のときだけで、範囲の違いを書く', async ({ page }) => {
  await seed(page);
  // 月の初めに間違えたきりの 2 語は期限を過ぎているので、残りが 0 にならない
  await put(page, 'de', book({ also: [at(11)], dann: [at(9, 1)], dort: [at(9, 2)] }, 0));
  await page.goto('/?lang=de&tab=study');
  const names = page.locator('#study-today .sumbox span');
  const note = page.locator('main .sumnote');
  await expect(names).toHaveText(['回答した語', '回答数', '残りの語']);
  // 残りは、上の説明文の「今日の残り」と同じ数
  const left = /今日の残り (\d+) 語/.exec(await page.locator('main').innerText())?.[1] ?? '';
  expect(Number(left)).toBeGreaterThan(0);
  await expect(startBoxes(page)).toHaveText(['3', '4', left]);
  await expect(note).toHaveText('回答した語と回答数は英語とドイツ語の合計、残りの語はこの単語帳の分です。');
  const top = async (/** @type {import('@playwright/test').Locator} */ l) => (await l.boundingBox())?.y ?? NaN;
  expect(await top(page.locator('#study-today'))).toBeLessThan(await top(page.getByRole('button', { name: '始める' })));
  const tops = await page.locator('#study-today .sumbox').evaluateAll((es) => es.map((e) => e.getBoundingClientRect().top));
  expect(new Set(tops).size, '3 つの箱が横に並ぶ').toBe(1);
  await fits(page, '開始画面');
  await page.getByLabel('出題する語').selectOption('mix');
  await expect(names).toHaveText(['回答した語', '回答数']);
  await expect(note).toHaveText('英語とドイツ語の合計です。');
  await page.goto('/?lang=all&tab=study');
  await expect(names).toHaveText(['回答した語', '回答数', '残りの語']);
  await expect(note).toHaveText('英語とドイツ語の合計です。');
});

test('ほかの言語の単語帳が読めなくても、ページは使えて、入っていないことを知らせる', async ({ page }) => {
  await seed(page);
  // 英語の名前のデータベースに、ドイツ語の単語帳の形で書く(英語としては読めない)
  await put(page, 'en', DE(), 'de');
  await page.goto('/?lang=de&tab=stats');
  await expect(row(page)).toHaveText(rowText(1, 1));
  await expect(row(page)).toHaveAttribute('title', /英語は読めないので入っていません/);
  await expect(page.locator('.sumnote .ng')).toHaveText('英語の単語帳が読めないので、その分は入っていません。');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await tab(page, '学習').click();
  await expect(page.locator('.sumnote .ng')).toHaveText('英語の単語帳が読めないので、その分は入っていません。');
});
