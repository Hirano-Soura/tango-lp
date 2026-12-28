// 誤答枠と日ごとの切り替え(T-5.19)を画面で通す。選び方と割り当ての規則は tests/core/scoreOrder.test.js、規則は Docs/21_Quiz.md §8。
import { test, expect } from '@playwright/test';
import { seedBook, storedBook, tab, fits } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */

/** 枠ありの日と、枠なしの日(割り当ては core の wrongSlotOn。見本はテスト「割り当ての見本」) */
const ON = new Date(2026, 11, 29, 12);
const OFF = new Date(2026, 11, 30, 12);

/**
 * 10 日前に間違えたままの語と、期限の来た正解済みの語 2 つ(最後に答えた語は出題から除かれるので、正解済みの語のほうを新しくする)。3 語とも今週枠の外になるように、新しい語を 1 つ足す。
 * @param {Date} now
 * @returns {import('../../core/book.js').Book}
 */
const BOOK = (now) => {
  /** @type {[string, string, 0 | 1, number][]} */
  const list = [['allocate', '割り当てる', 0, 10], ['tentative', '仮の', 1, 12], ['itinerary', '旅程', 1, 9]];
  const t = (/** @type {number} */ days) => new Date(now.getTime() - days * 24 * 3600_000).toISOString();
  return {
    words: [...list.map(([en, ja]) => ({ en, pos: '名', ja })), { en: 'budget', pos: '名', ja: '予算' }],
    added: { ...Object.fromEntries(list.map(([en]) => [`${en}|名`, '2026-11-01'])), 'budget|名': '2026-12-20' },
    records: {
      hist: Object.fromEntries(list.map(([en, , ok]) => [`${en}|名`, [ok]])),
      self: Object.fromEntries(list.map(([en, , ok]) => [`${en}|名`, [ok]])),
      last: Object.fromEntries(list.map(([en, , , d]) => [`${en}|名`, t(d)])),
      log: Object.fromEntries(list.map(([en, , ok, d]) => [`${en}|名`, [{ t: t(d), self: ok, hist: ok, scheme: 'G-v2', P: null }]])),
    },
    starred: [],
  };
};

/** @param {Page} page @param {number} v */
const setRandom = (page, v) => page.evaluate((x) => { Math.random = () => x; }, v);

/**
 * 時計と乱数を決めて、学習を始める。
 * @param {Page} page
 * @param {Date} now
 * @param {number} rnd 画面を開いたあとの乱数の値(0.1 なら誤答枠を引き、0.99 ならどの枠も引かない)
 */
async function begin(page, now, rnd) {
  await page.clock.setFixedTime(now);
  await page.goto('/');
  await seedBook(page, BOOK(now));
  await tab(page, '学習').click();
  await setRandom(page, rnd);
  await page.getByRole('button', { name: '始める' }).click();
}

/** @param {Page} page */
const newest = async (page) => Object.entries((await storedBook(page)).records.log ?? {})
  .flatMap(([k, a]) => a.map((e) => ({ k, ...e }))).sort((a, b) => ((a.t ?? '') < (b.t ?? '') ? 1 : -1))[0];

test('枠ありの日: 前に間違えたままの語が出て、G-v3 と枠の名前で記録される', async ({ page }) => {
  await begin(page, ON, 0.1);
  await expect(page.locator('.stem')).toHaveText('allocate');
  // どちらの日かは画面に出さない(見出しは、ほかの出題済みの語と同じ「復習」)
  await expect(page.locator('main p.meta').first()).toHaveText('1 問目 ｜ 正答 0 ｜ 第 1 段階 ｜ 復習');
  await fits(page, '誤答枠の問題');
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect.poll(() => newest(page)).toMatchObject({ k: 'allocate|名', t: ON.toISOString(), scheme: 'G-v3', P: 'wrong' });
});

test('枠なしの日: 同じ単語帳でも優先度の順のままで、G-v2 と記録される', async ({ page }) => {
  await begin(page, OFF, 0.99);
  await expect(page.locator('.stem')).not.toHaveText('allocate');
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect.poll(() => newest(page)).toMatchObject({ t: OFF.toISOString(), scheme: 'G-v2' });
  expect(typeof (await newest(page)).P).toBe('number');
});

test('枠ありの日に出した問題に、枠なしの日になってから答えても、出したときの名前で記録する', async ({ page }) => {
  await begin(page, ON, 0.1);
  await page.clock.setFixedTime(OFF);
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect.poll(() => newest(page)).toMatchObject({ k: 'allocate|名', t: OFF.toISOString(), scheme: 'G-v3', P: 'wrong' });
  // 次の問題は、枠なしの日の設定で選ぶ
  await setRandom(page, 0.99);
  await page.locator('[data-action="pick"]').first().click();
  await page.getByRole('button', { name: '次の問題 →' }).click();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect.poll(async () => Object.values((await storedBook(page)).records.log ?? {}).flat().filter((e) => e.t === OFF.toISOString()).map((e) => e.scheme).sort()).toEqual(['G-v2', 'G-v3']);
});
