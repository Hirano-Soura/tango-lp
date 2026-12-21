// 同じ単語帳を 2 つのタブで開いているとき、片方の操作がもう片方で付いた記録を消さないこと(T-5.13.3。Docs/22_Storage.md §4)。
// 読み直してから書く保存そのものは tests/app/mixed.test.js、「元に戻す」の戻し方の規則は tests/core/book.test.js が見る。
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { tab, storedBook, seedBook } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').BrowserContext} BrowserContext */

/** @returns {import('../../core/book.js').Book} */
const BOOK = () => ({
  words: [{ en: 'allocate', pos: '動', ja: '割り当てる' }, { en: 'budget', pos: '名', ja: '予算' }],
  added: { 'allocate|動': '2026-12-16', 'budget|名': '2026-12-16' },
  records: { hist: {}, self: {}, last: {}, log: {} },
  starred: [],
});

/**
 * タブ a(古い画面。url を開いたまま)と、あとから開いて 1 問答えたタブ b を作る。
 * @param {BrowserContext} context
 * @param {string} url
 */
async function twoTabs(context, url) {
  const a = await context.newPage();
  await a.goto('/');
  await seedBook(a, BOOK());
  await a.goto(url);
  const b = await context.newPage();
  await b.goto('/?lang=all&tab=study');
  await b.getByRole('button', { name: '始める' }).click();
  await b.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect.poll(() => answers(b)).toBe(1);
  return { a, b };
}

/** 保存してある回答ログの件数 @param {Page} page */
const answers = async (page) => Object.values((await storedBook(page)).records.log ?? {}).flat().length;
/** @param {Page} page */
const terms = async (page) => (await storedBook(page)).words.map((w) => w.en);
/** @param {Page} page @param {string} en */
const row = (page, en) => page.locator('ul.words > li').filter({ hasText: en });

test('別のタブで答えたあと、開いたままの画面で削除・編集・「元に戻す」をしても、答えた記録が残る', async ({ context }) => {
  const { a } = await twoTabs(context, '/?tab=list');
  await row(a, 'budget').getByRole('button', { name: '削除' }).click();
  await expect(a.locator('#toast')).toContainText('削除しました');
  expect(await terms(a)).toEqual(['allocate']);
  expect(await answers(a)).toBe(1);
  await a.locator('#toast').getByRole('button', { name: '元に戻す' }).click();
  await expect(a.locator('#toast')).toContainText('元に戻しました');
  expect(await terms(a)).toEqual(['allocate', 'budget']);
  expect(await answers(a)).toBe(1);
  await row(a, 'budget').getByRole('button', { name: '編集' }).click();
  await a.locator('#edit-form').getByLabel('意味').fill('予算(案)');
  await a.getByRole('button', { name: '保存する' }).click();
  await expect(a.locator('#toast')).toContainText('保存しました');
  expect((await storedBook(a)).words[1].ja).toBe('予算(案)');
  expect(await answers(a)).toBe(1);
});

test('別のタブで答えたあと、開いたままの画面で語を足す・取り込むをしても、答えた記録が残る', async ({ context }) => {
  const { a } = await twoTabs(context, '/?tab=add');
  await a.locator('#add-panel > summary').click();
  await a.locator('#add-form').getByLabel(/^見出し語/).fill('river');
  await a.locator('#add-form').getByLabel('意味').fill('川');
  await a.getByRole('button', { name: '追加する' }).click();
  await expect(a.locator('#toast')).toContainText('追加しました');
  expect(await terms(a)).toEqual(['allocate', 'budget', 'river']);
  expect(await answers(a)).toBe(1);
  await a.locator('#import-panel > summary').click();
  await a.getByLabel('貼り付ける内容').fill('itinerary | 名 | 旅程');
  await a.getByRole('button', { name: '確認表を作る' }).click();
  await a.getByRole('button', { name: '確定して取り込む' }).click();
  await expect(a.locator('#toast')).toContainText('取り込みました');
  expect(await terms(a)).toEqual(['allocate', 'budget', 'river', 'itinerary']);
  expect(await answers(a)).toBe(1);
});

test('別のタブで語が変わったら、「元に戻す」と古い確認表の確定は断り、別のタブの変更を消さない', async ({ context }) => {
  const { a, b } = await twoTabs(context, '/?tab=list');
  /** b で 1 語足す @param {string} en */
  const addInB = async (en) => {
    await b.goto('/?tab=add');
    await b.locator('#add-panel > summary').click();
    await b.locator('#add-form').getByLabel(/^見出し語/).fill(en);
    await b.locator('#add-form').getByLabel('意味').fill(en + 'の意味');
    await b.getByRole('button', { name: '追加する' }).click();
    await expect(b.locator('#toast')).toContainText('追加しました');
  };
  await row(a, 'budget').getByRole('button', { name: '削除' }).click();
  await expect(a.locator('#toast')).toContainText('削除しました');
  await addInB('river');
  await a.locator('#toast').getByRole('button', { name: '元に戻す' }).click();
  await expect(a.locator('#toast')).toContainText('元に戻せませんでした');
  expect(await terms(a)).toEqual(['allocate', 'river']);
  // 断ったあとの画面は、保存してある今の単語帳を見せる
  await expect(row(a, 'river')).toHaveCount(1);

  await tab(a, '追加').click();
  await a.locator('#import-panel > summary').click();
  await a.getByLabel('貼り付ける内容').fill('itinerary | 名 | 旅程');
  await a.getByRole('button', { name: '確認表を作る' }).click();
  await addInB('cloud');
  await a.getByRole('button', { name: '確定して取り込む' }).click();
  await expect(a.locator('#import-msg.err')).toContainText('単語帳が変わりました');
  expect(await terms(a)).toEqual(['allocate', 'river', 'cloud']);
  // 作り直せば、別のタブで足した語も残したまま取り込める
  await a.getByRole('button', { name: '確認表を作る' }).click();
  await a.getByRole('button', { name: '確定して取り込む' }).click();
  await expect(a.locator('#toast')).toContainText('取り込みました');
  expect(await terms(a)).toEqual(['allocate', 'river', 'cloud', 'itinerary']);
  expect(await answers(a)).toBe(1);
});

test('別のタブで答えたあと、開いたままの画面で書き出したバックアップにも、答えた記録が入る', async ({ context }) => {
  const { a } = await twoTabs(context, '/?tab=settings');
  const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: '書き出す' }).click()]);
  const file = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  expect(Object.values(file.records.log).flat()).toHaveLength(1);
  await expect(a.locator('main')).toContainText('記録件数 1');
});
