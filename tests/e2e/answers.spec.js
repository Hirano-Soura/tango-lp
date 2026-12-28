// 回答の履歴(1 回答 1 行。T-5.20)を画面で通す。規則は Docs/22_Storage.md §4.1。
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { seedBook, tab, fits } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */

/** この機能を入れる前の回答が 1 件ある単語帳 @returns {import('../../core/book.js').Book} */
const BOOK = () => ({
  words: ['allocate', 'tentative', 'itinerary', 'budget'].map((en, i) => ({ en, pos: '名', ja: ['割り当て', '仮', '旅程', '予算'][i] })),
  added: Object.fromEntries(['allocate', 'tentative', 'itinerary', 'budget'].map((en) => [`${en}|名`, '2026-12-01'])),
  records: { hist: { 'budget|名': [0] }, self: { 'budget|名': [1] }, last: { 'budget|名': '2026-12-02T03:00:00.000Z' }, log: { 'budget|名': [{ t: '2026-12-02T03:00:00.000Z', self: 1, hist: 0, scheme: 'mix', P: null }] } },
  starred: [],
});

/** @param {Page} page */
async function saveCsv(page) {
  await tab(page, '記録').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '回答の履歴を CSV で保存' }).click()]);
  const text = await readFile(await dl.path(), 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  return { name: dl.suggestedFilename(), lines: text.slice(1).split('\r\n') };
}

test('答えた分と、入れる前の回答が 1 行ずつ CSV に出る。混合のページでも同じ行になる', async ({ page }) => {
  await page.goto('/');
  await seedBook(page, BOOK());
  await tab(page, '学習').click();
  await page.getByRole('button', { name: '始める' }).click();
  const word = await page.locator('.stem').innerText();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  const a = await saveCsv(page);
  await fits(page, '記録タブ');
  expect(a.name).toMatch(/^tango-drill_回答の履歴_en_.*\.csv$/);
  expect(a.lines).toHaveLength(3);
  expect(a.lines[1]).toMatch(/^en,budget,名,2026-12-02,mis,2026-12-02T03:00:00\.000Z,mix,,en,/);
  expect(a.lines[2]).toMatch(new RegExp(`^en,${word},名,\\d{4}-\\d\\d-\\d\\d,no,`));
  await page.goto('/?lang=all');
  const b = await saveCsv(page);
  expect(b.name).toContain('_all_');
  expect(b.lines).toEqual(a.lines);
});

test('まだ回答が無ければ、ファイルを作らずに知らせる', async ({ page }) => {
  await page.goto('/');
  await tab(page, '記録').click();
  await page.getByRole('button', { name: '回答の履歴を CSV で保存' }).click();
  await expect(page.locator('#answers-msg')).toHaveText('保存できませんでした: まだ回答がありません');
});
