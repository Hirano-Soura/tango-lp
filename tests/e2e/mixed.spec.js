// 混合の単語帳(?lang=all。Docs/26_Languages.md §5)と、言語の切り替えの行(Docs/23_Screens.md §1)を画面で通す。
// まとめ方・今週枠・誤答・回答ログの from の規則は tests/core/multiBook.test.js、読んでから書く保存は tests/app/mixed.test.js が見る。
import { test, expect } from '@playwright/test';
import { tab, fits } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../../core/book.js').Book} Book */

const MIXED = '/?lang=all';

/** @returns {Book} */
const EN_BOOK = () => ({
  words: [{ en: 'allocate', pos: '動', ja: '割り当てる' }, { en: 'also', pos: '副', ja: 'もまた' }],
  added: { 'allocate|動': '2026-12-16', 'also|副': '2026-12-16' },
  records: { hist: {}, self: {}, last: {}, log: {} },
  starred: [],
});

/** @returns {Book} */
const DE_BOOK = () => ({
  words: [{ en: 'Hund', pos: '名', gender: 'm', plural: 'Hunde', ja: '犬' }, { en: 'also', pos: '副', ja: 'だから' }],
  added: { 'Hund|名|m': '2026-12-15', 'also|副': '2026-12-15' },
  records: { hist: {}, self: {}, last: {}, log: {} },
  starred: [],
});

/**
 * 言語の単語帳の保存層を、ページの中で開いて fn を回す(画面を通さずに置く・読む)。
 * @template T
 * @param {Page} page
 * @param {string} id 言語の ID
 * @param {'load' | 'save'} op
 * @param {Book} [book]
 * @returns {Promise<Book>}
 */
async function langBook(page, id, op, book) {
  return page.evaluate(async ([lid, o, b]) => {
    // ブラウザの中で、配信している保存層と言語の宣言を読み込む(パスはページの URL から見たもの。helpers.js の storedBook と同じ)
    const storagePath = '/app/storage.js';
    const langPath = '/core/lang.js';
    const { openStorage } = /** @type {typeof import('../../app/storage.js')} */ (await import(storagePath));
    const { LANGS } = /** @type {typeof import('../../core/lang.js')} */ (await import(langPath));
    const s = await openStorage(indexedDB, { lang: LANGS[/** @type {string} */ (lid)] });
    if (o === 'save') await s.save(/** @type {Book} */ (b));
    const { book: got } = await s.load('2000-01-01');
    s.close();
    return got;
  }, /** @type {const} */ ([id, op, book]));
}

/** @param {Page} page */
async function seedBoth(page) {
  await page.goto('/');
  await langBook(page, 'en', 'save', EN_BOOK());
  await langBook(page, 'de', 'save', DE_BOOK());
}

test('言語の切り替え: どの 2 つの間も 1 回で移れ、今のタブを引き継ぐ。今のページに印が付く', async ({ page }) => {
  await seedBoth(page);
  await page.goto('/?lang=de');
  const langs = page.locator('#langs');
  await expect(langs.locator('a')).toHaveText(['混合', '英語', 'ドイツ語']);
  await expect(langs.locator('a[aria-current="page"]')).toHaveText('ドイツ語');
  await tab(page, '単語帳').click();
  // ドイツ語 → 混合(単語帳タブのまま)
  await langs.getByRole('link', { name: '混合' }).click();
  await expect(page).toHaveURL(/\?lang=all&tab=list$/);
  await expect(page.locator('header h1')).toHaveText('単語ドリル(混合)');
  await expect(tab(page, '単語帳')).toHaveAttribute('aria-selected', 'true');
  await expect(langs.locator('a[aria-current="page"]')).toHaveText('混合');
  // 混合 → 英語 → ドイツ語 → 混合
  await tab(page, '記録').click();
  await langs.getByRole('link', { name: '英語' }).click();
  await expect(page).toHaveURL(/\?lang=en&tab=stats$/);
  await expect(page.locator('header h1')).toHaveText('単語ドリル');
  await expect(tab(page, '記録')).toHaveAttribute('aria-selected', 'true');
  await langs.getByRole('link', { name: 'ドイツ語' }).click();
  await expect(page).toHaveURL(/\?lang=de&tab=stats$/);
  await expect(page.locator('header h1')).toHaveText('単語ドリル(ドイツ語)');
  await langs.getByRole('link', { name: '混合' }).click();
  await expect(page).toHaveURL(/\?lang=all&tab=stats$/);
  await fits(page, '言語の切り替えの行');
});

test('混合の学習: 両方の言語の語を出し、答えた記録はその語の言語の単語帳に from: "all" 付きで残る。復習ミックスは選べない', async ({ page }) => {
  await seedBoth(page);
  await page.goto(MIXED);
  await tab(page, '学習').click();
  const source = page.getByLabel('出題する語');
  await expect(source).toHaveValue('G-v2');
  await expect(source.locator('option[value="mix"]')).toHaveCount(0);
  await expect(page.locator('main')).toContainText('今日の残り');
  await expect(page.locator('main')).toContainText('混合の単語帳');
  // スコア出題で 1 問: 回答ログに方式・優先度と from が残る
  await page.getByRole('button', { name: '始める' }).click();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  const first = [...Object.values((await langBook(page, 'en', 'load')).records.log ?? {}), ...Object.values((await langBook(page, 'de', 'load')).records.log ?? {})].flat();
  expect(first).toHaveLength(1);
  expect(first[0]).toMatchObject({ scheme: expect.stringMatching(/^G-v[23]$/), from: 'all' });
  expect(typeof first[0].P === 'number' || first[0].P === 'new' || first[0].P === 'week').toBe(true);
  // 追加日の古い順(順番が決まる)で全語: ドイツ語(12-15)の 2 語 → 英語(12-16)の 2 語
  await page.getByRole('button', { name: '中断' }).click();
  await page.getByRole('button', { name: 'やめて条件を変える' }).click();
  await source.selectOption('oldest');
  await page.getByLabel('語数').selectOption('all');
  await page.getByRole('button', { name: '始める' }).click();
  /** @type {string[]} */
  const marks = [];
  for (let i = 0; i < 4; i++) {
    await expect(page.locator('main p.meta').first()).toContainText(`${i + 1} / 4`);
    marks.push((await page.locator('.stemrow .langmark').textContent()) ?? '');
    // 見出し語の lang 属性は語の言語
    expect(await page.locator('.stem').getAttribute('lang')).toBe(marks[i] === '独' ? 'de' : 'en');
    for (const b of await page.locator('.forms-row b').all()) expect(await b.getAttribute('lang')).toBe(marks[i] === '独' ? 'de' : 'en');
    await page.getByRole('button', { name: 'わからない', exact: true }).click();
    await page.locator('[data-action="pick"]').first().click();
    await page.getByRole('button', { name: '次の問題 →' }).click();
  }
  expect(marks).toEqual(['独', '独', '英', '英']);
  const en = await langBook(page, 'en', 'load');
  const de = await langBook(page, 'de', 'load');
  for (const b of [en, de]) {
    const logs = Object.values(b.records.log ?? {}).flat().filter((e) => e.scheme === 'oldest');
    expect(logs).toHaveLength(2);
    for (const e of logs) expect(e.from).toBe('all');
    // 鍵は元の単語帳の鍵(言語の印は付かない)
    for (const k of Object.keys(b.records.log ?? {})) expect(k).not.toMatch(/^[a-z]+:/);
  }
  // 同じ鍵の also|副 は、英語とドイツ語で別の語として答えた(追加日の古い順で 1 回ずつ)
  expect(en.records.log?.['also|副']?.filter((e) => e.scheme === 'oldest')).toHaveLength(1);
  expect(de.records.log?.['also|副']?.filter((e) => e.scheme === 'oldest')).toHaveLength(1);
  // 陽性対照: 1 つの言語の単語帳で答えた回答には from が付かない
  await page.goto('/?lang=de');
  await tab(page, '学習').click();
  await page.getByLabel('出題する語').selectOption('G-v2');
  await page.getByRole('button', { name: '始める' }).click();
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  const de2 = await langBook(page, 'de', 'load');
  const g = Object.values(de2.records.log ?? {}).flat().filter((e) => /^G-v[23]$/.test(e.scheme));
  expect(g.filter((e) => e.from === undefined)).toHaveLength(1);
});

test('混合の追加タブ: 語は足せず、各言語の単語帳の追加タブを開くボタンを出す', async ({ page }) => {
  await seedBoth(page);
  await page.goto(MIXED);
  await tab(page, '追加').click();
  await expect(page.locator('#add-form')).toHaveCount(0);
  const panel = page.locator('#add-mixed');
  await expect(panel.getByRole('link')).toHaveText(['英語の単語帳で追加', 'ドイツ語の単語帳で追加']);
  await panel.getByRole('link', { name: 'ドイツ語の単語帳で追加' }).click();
  await expect(page).toHaveURL(/\?lang=de&tab=add$/);
  await expect(tab(page, '追加')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('見出し語(ドイツ語)')).toBeAttached();
});

test('混合の単語帳タブ: 言語の印を付けて全言語の語を並べ、言語の名前で絞れる。編集は各言語の単語帳で、印は元の単語帳に書く', async ({ page }) => {
  await seedBoth(page);
  await page.goto(MIXED);
  await tab(page, '単語帳').click();
  const words = page.locator('ul.words > li');
  await expect(words).toHaveCount(4);
  await expect(words.locator('.langmark')).toHaveText(['英', '英', '独', '独']);
  // 変化の行(die Hunde)も、ページの言語(英語)ではなく語の言語の lang 属性を持つ
  await expect(words.locator('.forms-row b')).toHaveText(['die Hunde']);
  await expect(words.locator('.forms-row b')).toHaveAttribute('lang', 'de');
  await expect(page.getByRole('button', { name: '編集' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '削除' })).toHaveCount(0);
  await page.getByLabel('絞り込み').fill('ドイツ語');
  await expect(words).toHaveCount(2);
  await expect(words.locator('.langmark')).toHaveText(['独', '独']);
  await page.getByLabel('絞り込み').fill('ドイツ語 also');
  await expect(words).toHaveCount(1);
  // 印: ドイツ語の also に付けると、ドイツ語の単語帳にだけ付く
  await words.first().getByRole('button', { name: '印' }).click();
  await expect(words.first().getByRole('button', { name: '印' })).toHaveAttribute('aria-pressed', 'true');
  expect((await langBook(page, 'de', 'load')).starred).toEqual(['also|副']);
  expect((await langBook(page, 'en', 'load')).starred).toEqual([]);
  // 編集はその語の言語の単語帳で
  await words.first().getByRole('link', { name: 'ドイツ語で編集' }).click();
  await expect(page).toHaveURL(/\?lang=de&tab=list$/);
  await fits(page, '単語帳タブ');
});

test('混合の記録・設定タブ: 記録に言語の列、設定にバックアップと声は各言語の単語帳でとの案内', async ({ page }) => {
  await seedBoth(page);
  await page.goto(MIXED);
  await tab(page, '記録').click();
  await page.getByRole('button', { name: '回答した語だけ' }).click();
  await expect(page.locator('thead th').first()).toHaveText('言語');
  await expect(page.locator('tbody tr')).toHaveCount(4);
  await tab(page, '設定').click();
  await expect(page.locator('#backup-panel').getByRole('link')).toHaveText(['英語の単語帳のバックアップ', 'ドイツ語の単語帳のバックアップ']);
  await expect(page.locator('#backup-file')).toHaveCount(0);
  await expect(page.locator('#speechVoice')).toHaveCount(0);
  await fits(page, '設定タブ');
});

test('?tab=notice で通知タブから始めても、タブを押して開いたときと同じく既読になり、赤い点が消えて「新着」が付く', async ({ page }) => {
  await seedBoth(page);
  // 陽性対照: ほかのタブから始めると、読んでいない重要なお知らせの点が出る
  await page.goto('/?lang=all&tab=list');
  const dot = page.locator('[data-tab="notice"] .dot');
  await expect(dot).toHaveCount(1);
  await page.goto('/?lang=all&tab=notice');
  await expect(tab(page, '通知')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('main')).toContainText('新着');
  await expect(dot).toHaveCount(0);
  // 既読は残る(開き直しても点が出ない)
  await page.goto('/?lang=all&tab=list');
  await expect(tab(page, '単語帳')).toHaveAttribute('aria-selected', 'true');
  await expect(dot).toHaveCount(0);
});

test('内蔵語彙を切っていて、語が 4 語未満の言語があれば、その言語の名前を挙げてカードで出すと知らせる(ほかの言語が 4 語以上でも)', async ({ page }) => {
  const de = DE_BOOK();
  de.words = [...de.words, { en: 'Tisch', pos: '名', gender: 'm', ja: '机' }, { en: 'laufen', pos: '動', ja: '走る' }];
  await page.goto('/?lang=de');
  await langBook(page, 'en', 'save', EN_BOOK());
  await langBook(page, 'de', 'save', de);
  await page.goto('/?lang=all&tab=settings');
  await page.getByLabel('4 択の誤答に内蔵の語彙を使う').uncheck();
  await tab(page, '学習').click();
  await expect(page.locator('.stagebanner')).toContainText('英語の語が 4 語未満');
  await expect(page.locator('.stagebanner')).not.toContainText('ドイツ語');
});
