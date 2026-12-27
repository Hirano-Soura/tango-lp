// 今日の「回答した語」と「回答数」(T-5.18)を画面で通す。数え方の規則は tests/core/todayCount.test.js、
// ほかの言語の読み取りは tests/app/todayCount.test.js が見る。ここでは、タブの行の右端と記録タブに同じ数が出て、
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
 * @returns {Book}
 */
function book(m) {
  /** @type {Book} */
  const b = { words: [], added: {}, records: { hist: {}, self: {}, last: {}, log: {} }, starred: [] };
  for (const [en, ts] of Object.entries(m)) {
    const k = `${en}|副`;
    b.words.push({ en, pos: '副', ja: `${en}の訳` });
    b.added[k] = '2026-12-20';
    if (!ts.length) continue;
    Object.assign(b.records.hist, { [k]: ts.map(() => 1) });
    Object.assign(b.records.self, { [k]: ts.map(() => 1) });
    Object.assign(b.records.last ?? {}, { [k]: ts[ts.length - 1] });
    Object.assign(b.records.log ?? {}, { [k]: ts.map((t) => ({ t, self: 1, hist: 1, scheme: 'G-v2', P: 1 })) });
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

/** @param {Page} page */
const pill = (page) => page.locator('#today-count');
/** @param {Page} page @param {'today' | 'all'} which */
const boxes = (page, which) => page.locator(`#sum-${which} .sumbox b`);

test('英語・ドイツ語・混合のどのページでも、どのタブでも、両方の言語の今日の合計が出る。記録タブは今日とこれまでに分かれる', async ({ page }) => {
  await seed(page);
  for (const lang of ['en', 'de', 'all']) {
    await page.goto(`/?lang=${lang}`);
    for (const name of ['学習', '単語帳', '追加', '記録', '設定', 'Q&A', '通知']) {
      await tab(page, name).click();
      await expect(pill(page), `${lang} ${name}`).toHaveText('今日 3語・4回');
    }
    await expect(pill(page)).toHaveAttribute('title', '今日の回答した語と回答数(英語とドイツ語の合計)');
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
  await expect(pill(page)).toHaveText('今日 2語・3回');
  await page.getByLabel('出題する語').selectOption('shuffle');
  await page.getByRole('button', { name: '始める' }).click();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect(pill(page)).toHaveText('今日 3語・4回');
  // 「わからない」のあとに選んだものは記録に入らないので、数も増えない
  await page.locator('.choices .choice').first().click();
  await expect(pill(page)).toHaveText('今日 3語・4回');
  await page.reload();
  await page.getByLabel('出題する語').selectOption('shuffle');
  await page.getByRole('button', { name: '始める' }).click();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect(pill(page)).toHaveText('今日 3語・5回');
});

test('タブの行の右端に出て、スマホ幅でも見出しの高さを増やさない。3 桁でもはみ出さない', async ({ page }, info) => {
  await seed(page);
  const many = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`w${i}`, [at(9), at(10)]]));
  for (const [b, text] of /** @type {const} */ ([[DE(), '今日 3語・4回'], [book(many), '今日 122語・243回']])) {
    await put(page, 'de', b);
    await page.goto('/?lang=de&tab=study');
    await expect(pill(page)).toHaveText(text);
    const m = await page.evaluate(() => {
      const el = /** @type {HTMLElement} */ (document.getElementById('today-count'));
      const nav = /** @type {HTMLElement} */ (document.getElementById('tabs'));
      const header = /** @type {HTMLElement} */ (document.querySelector('header'));
      const right = nav.getBoundingClientRect().right - el.getBoundingClientRect().right;
      const withIt = header.offsetHeight;
      el.style.display = 'none';
      const without = header.offsetHeight;
      el.style.display = '';
      return { right, withIt, without };
    });
    expect(Math.abs(m.right), `右端(${info.project.name})`).toBeLessThan(1);
    expect(m.withIt, `見出しの高さ(${info.project.name} ${text})`).toBe(m.without);
    await fits(page, text);
  }
});

test('画面に戻ったとき、別のタブの回答と日付の変わり目が入る。入力中の欄は消えない', async ({ page }) => {
  await seed(page);
  await page.goto('/?lang=en&tab=add');
  await page.locator('#add-panel > summary').click();
  await page.getByLabel('見出し語(英語)').fill('typing');
  await put(page, 'de', book({ also: [at(11)], dann: [at(12)] }));
  await expect(pill(page)).toHaveText('今日 3語・4回');
  const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await back();
  await expect(pill(page)).toHaveText('今日 4語・5回');
  await expect(page.getByLabel('見出し語(英語)')).toHaveValue('typing');
  // 次の日の 0 時を過ぎると 0 から数える。記録タブの箱も変わる
  await tab(page, '記録').click();
  await expect(boxes(page, 'today')).toHaveText(['4', '5']);
  await page.clock.setFixedTime(new Date(2026, 11, 29, 0, 0, 1));
  await back();
  await expect(pill(page)).toHaveText('今日 0語・0回');
  await expect(boxes(page, 'today')).toHaveText(['0', '0']);
});

test('ほかの言語の単語帳が読めなくても、ページは使えて、入っていないことを知らせる', async ({ page }) => {
  await seed(page);
  // 英語の名前のデータベースに、ドイツ語の単語帳の形で書く(英語としては読めない)
  await put(page, 'en', DE(), 'de');
  await page.goto('/?lang=de&tab=stats');
  await expect(pill(page)).toHaveText('今日 1語・1回');
  await expect(pill(page)).toHaveAttribute('title', /英語は読めないので入っていません/);
  await expect(page.locator('.sumnote .ng')).toHaveText('英語の単語帳が読めないので、その分は入っていません。');
  await expect(page.locator('tbody tr')).toHaveCount(1);
});
