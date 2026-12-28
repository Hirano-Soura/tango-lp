// 学習タブの出題順・語数の選択と、中断・再開(Docs/23_Screens.md §4、Docs/21_Quiz.md §7)。
import { test, expect } from '@playwright/test';
import { seedBook, storedBook, tab, fits } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */

/**
 * 回答数・正答率・最後の回答日時がばらばらの 5 語。
 * - 回答数の少ない順: secure(0) → itinerary(1) → tentative(2) → allocate(3) → budget(4)
 * - 正答率の低い順: itinerary(0%) → budget(25%) → tentative(50%) → allocate(100%) → secure(回答なし)
 * - 最後に解いてから時間がたった順: secure(回答なし) → itinerary(日時なし) → tentative(9/20) → budget(9/25) → allocate(9/29)
 * @returns {import('../../core/book.js').Book}
 */
const BOOK = () => ({
  words: [
    { en: 'allocate', pos: '動', ja: '割り当てる' },
    { en: 'tentative', pos: '形', ja: '仮の' },
    { en: 'itinerary', pos: '名', ja: '旅程' },
    { en: 'secure', pos: '形', ja: '安全な' },
    { en: 'budget', pos: '名', ja: '予算' },
  ],
  added: {
    'allocate|動': '2026-09-01', 'tentative|形': '2026-09-02', 'itinerary|名': '2026-09-03', 'secure|形': '2026-09-04', 'budget|名': '2026-09-05',
  },
  records: {
    hist: { 'allocate|動': [1, 1, 1], 'tentative|形': [0, 1], 'itinerary|名': [0], 'budget|名': [1, 0, 0, 0] },
    self: {},
    last: { 'allocate|動': '2026-09-29T00:00:00.000Z', 'tentative|形': '2026-09-20T00:00:00.000Z', 'budget|名': '2026-09-25T00:00:00.000Z' },
  },
  starred: [],
});

/**
 * カード形式で最後までめくり、出た見出し語を順に返す(カードは記録しないので、単語帳を変えずに並びだけを見られる)。
 * @param {Page} page
 * @param {string} source 出題する語の選択肢の表示名
 * @param {string} count 語数の選択肢の値
 */
async function cardOrder(page, source, count) {
  await page.getByLabel('出題する語').selectOption({ label: source });
  await page.getByLabel('語数').selectOption(count);
  await page.getByLabel('形式').selectOption('card');
  await page.getByRole('button', { name: '始める' }).click();
  const out = [];
  while (!(await page.getByText('枚を見終わりました').count())) {
    out.push(await page.locator('.stem').textContent());
    await page.getByRole('button', { name: '次へ →' }).click();
  }
  await page.getByRole('button', { name: '条件を変える' }).click();
  return out;
}

test('出題順を選ぶと、その順で選んだ語数だけ出る。復習ミックスでは語数を選べない', async ({ page }) => {
  await page.goto('/');
  await seedBook(page, BOOK());
  await tab(page, '学習').click();
  await expect(page.getByLabel('語数')).toBeDisabled();
  expect(await cardOrder(page, '回答数の少ない順', 'all')).toEqual(['secure', 'itinerary', 'tentative', 'allocate', 'budget']);
  expect(await cardOrder(page, '正答率の低い順', '10')).toEqual(['itinerary', 'budget', 'tentative', 'allocate', 'secure']);
  expect(await cardOrder(page, '最後に解いてから時間がたった順', 'all')).toEqual(['secure', 'itinerary', 'tentative', 'budget', 'allocate']);
  expect(await cardOrder(page, '追加日の新しい順', 'all')).toEqual(['budget', 'secure', 'itinerary', 'tentative', 'allocate']);
  expect(await cardOrder(page, '追加日の古い順', 'all')).toEqual(['allocate', 'tentative', 'itinerary', 'secure', 'budget']);
  expect((await cardOrder(page, 'すべての語(シャッフル)', 'all')).sort()).toEqual(['allocate', 'budget', 'itinerary', 'secure', 'tentative']);
  // 語数の選択が効く(陽性対照: 上の「すべて」で 5 語出ている)
  await page.getByLabel('出題する語').selectOption({ label: '正答率の低い順' });
  await page.getByLabel('語数').selectOption('10');
  await page.getByLabel('形式').selectOption('choice');
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.locator('.stem')).toHaveText('itinerary');
  await expect(page.locator('p.meta').first()).toContainText('1 / 5 ｜ 正答 0 ｜ 第 1 段階 ｜ 正答率 0%(1 回)');
  // 5 語より少ない語数を選べるよう、単語帳を 12 語にして 10 語に切り詰まることを見る
  const big = BOOK();
  for (let i = 0; i < 7; i++) {
    big.words.push({ en: `word${i}`, pos: '名', ja: `語${i}` });
    big.added[`word${i}|名`] = '2026-09-06';
  }
  await seedBook(page, big);
  await tab(page, '学習').click();
  await page.getByLabel('出題する語').selectOption({ label: '回答数の少ない順' });
  await page.getByLabel('語数').selectOption('10');
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.locator('p.meta').first()).toContainText('1 / 10');
});

test('中断すると、ここまでの結果を出し、別のタブへ移っても続きから再開できる。記録は二重にならない', async ({ page }) => {
  await page.goto('/');
  await seedBook(page, BOOK());
  await tab(page, '学習').click();
  await page.getByLabel('出題する語').selectOption({ label: '回答数の少ない順' });
  await page.getByLabel('語数').selectOption('all');
  await page.getByRole('button', { name: '始める' }).click();
  // 1 問目: 正解してから次へ進む
  await expect(page.locator('.stem')).toHaveText('secure');
  await page.getByRole('button', { name: 'わかる', exact: true }).click();
  await page.getByRole('button', { name: '安全な', exact: true }).click();
  await page.getByRole('button', { name: '次の問題 →' }).click();
  // 2 問目: 「わからない」で記録したところ(第 2 段階)で中断する
  await expect(page.locator('.stem')).toHaveText('itinerary');
  await page.getByRole('button', { name: 'わからない', exact: true }).click();
  await expect(page.locator('.stagebanner')).toContainText('不正解として記録済み');
  await page.getByRole('button', { name: '中断' }).click();
  await expect(page.getByRole('heading', { name: '学習(中断中)' })).toBeVisible();
  await expect(page.locator('.panel')).toContainText('2 / 5 問目で中断しています ｜ ここまでの正答 1 / 2');
  await fits(page, '中断中の画面');
  // 別のタブへ移って戻っても中断したまま
  await tab(page, '記録').click();
  await tab(page, '学習').click();
  await expect(page.getByRole('heading', { name: '学習(中断中)' })).toBeVisible();
  // 再開すると、中断した段階(第 2 段階・記録済み)から続く
  await page.getByRole('button', { name: '続きから再開' }).click();
  await expect(page.locator('.stem')).toHaveText('itinerary');
  await expect(page.locator('.stagebanner')).toContainText('不正解として記録済み');
  await page.getByRole('button', { name: '旅程', exact: true }).click();
  let book = await storedBook(page);
  expect(book.records.hist['secure|形']).toEqual([1]);
  expect(book.records.hist['itinerary|名']).toEqual([0, 0]);
  // 第 1 段階でも中断でき、やめると条件の選択に戻る(記録は残る)
  await page.getByRole('button', { name: '次の問題 →' }).click();
  await page.getByRole('button', { name: '中断' }).click();
  await page.getByRole('button', { name: 'やめて条件を変える' }).click();
  await expect(page.getByRole('button', { name: '始める' })).toBeVisible();
  book = await storedBook(page);
  expect(book.records.hist['itinerary|名']).toEqual([0, 0]);
  expect(Object.keys(book.records.last ?? {}).sort()).toEqual(['allocate|動', 'budget|名', 'itinerary|名', 'secure|形', 'tentative|形']);
});

test('カード形式でも中断・再開でき、中断したカードから続く', async ({ page }) => {
  await page.goto('/');
  await seedBook(page, BOOK());
  await tab(page, '学習').click();
  await page.getByLabel('出題する語').selectOption({ label: '追加日の古い順' });
  await page.getByLabel('形式').selectOption('card');
  await page.getByRole('button', { name: '始める' }).click();
  await page.getByRole('button', { name: '次へ →' }).click();
  await expect(page.locator('.stem')).toHaveText('tentative');
  await page.getByRole('button', { name: '中断' }).click();
  await expect(page.locator('.panel')).toContainText('2 / 5 問目で中断しています');
  await expect(page.locator('.panel')).not.toContainText('正答');
  await page.getByRole('button', { name: '続きから再開' }).click();
  await expect(page.locator('.stem')).toHaveText('tentative');
});

test('スコア出題(既定の案G): 1 問ずつ出し、回答ログに方式と優先度が残り、開き直して始めても最後に答えた語を先頭に出さない', async ({ page }) => {
  await page.goto('/');
  await seedBook(page, BOOK());
  await page.reload();
  await tab(page, '学習').click();
  // 既定は案G。語数は選べず、今日の残りを出す
  await expect(page.getByLabel('出題する語')).toHaveValue('G-v2');
  await expect(page.getByLabel('語数')).toBeDisabled();
  await expect(page.locator('main')).toContainText('今日の残り');
  await page.getByRole('button', { name: '始める' }).click();
  /** @type {string[]} */
  const seen = [];
  for (let i = 0; i < 3; i++) {
    await expect(page.locator('main p.meta').first()).toContainText(`${i + 1} 問目`);
    const en = (await page.locator('.stem').textContent())?.trim() ?? '';
    if (seen.length) expect(en, '直前に答えた語をすぐに出した').not.toBe(seen[seen.length - 1]);
    seen.push(en);
    await page.getByRole('button', { name: 'わからない', exact: true }).click();
    await page.locator('[data-action="pick"]').first().click();
    await page.getByRole('button', { name: '次の問題 →' }).click();
  }
  const book = await storedBook(page);
  const logs = Object.values(book.records.log ?? {}).flat().filter((e) => /^G-v[23]$/.test(e.scheme)); // 版の名前は日ごとの切り替えで変わる(T-5.19)
  expect(logs).toHaveLength(3);
  for (const e of logs) expect(typeof e.P === 'number' || ['new', 'week', 'wrong'].includes(String(e.P))).toBe(true);
  // 開き直して始める: 最後に答えた語(3 問目)は先頭に来ない
  await page.reload();
  await tab(page, '学習').click();
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.locator('.stem')).not.toHaveText(seen[2]);
  // 選んだ方式は端末の設定に残る
  await page.getByRole('button', { name: '中断' }).click();
  await page.getByRole('button', { name: 'やめて条件を変える' }).click();
  await page.getByLabel('出題する語').selectOption('E-v1');
  // 設定の保存は非同期なので、保存を見届けてから開き直す(待たずに開き直すと、保存の前に読んで既定の G-v2 に戻ることがあった)
  await expect.poll(() => page.evaluate(async () => {
    const path = '/app/storage.js';
    const { openStorage } = /** @type {typeof import('../../app/storage.js')} */ (await import(path));
    const s = await openStorage(indexedDB);
    const { studySource } = await s.loadSettings();
    s.close();
    return studySource;
  })).toBe('E-v1');
  await page.reload();
  await tab(page, '学習').click();
  await expect(page.getByLabel('出題する語')).toHaveValue('E-v1');
});

/**
 * 1 語だけの単語帳。記録を渡さなければ、まだ答えていない語。
 * @param {{ hist: (0 | 1)[], hoursAgo: number }} [rec]
 * @returns {import('../../core/book.js').Book}
 */
const ONE = (rec) => ({
  words: [{ en: 'allocate', pos: '動', ja: '割り当てる' }],
  added: { 'allocate|動': '2026-09-01' },
  records: rec
    ? { hist: { 'allocate|動': rec.hist }, self: {}, last: { 'allocate|動': new Date(Date.now() - rec.hoursAgo * 3600_000).toISOString() } }
    : { hist: {}, self: {}, last: {} },
  starred: [],
});

/**
 * 上から「見出し → 保持率の行 → 問題カード → 今日の残り」の順に、重ならずに並ぶこと。
 * @param {Page} page
 * @param {string} where
 */
async function expectScoreLayout(page, where) {
  const parts = [page.locator('main p.meta').first(), page.locator('main .recall'), page.locator('main .q'), page.getByText(/今日の残り/)];
  let bottom = -1;
  for (const [i, p] of parts.entries()) {
    await expect(p, `${where}: ${i} 番目`).toHaveCount(1);
    const box = await p.boundingBox();
    if (!box) throw new Error(`${where}: ${i} 番目が見えない`);
    expect(box.y, `${where}: ${i} 番目が前の部分より下に無い`).toBeGreaterThanOrEqual(bottom);
    bottom = box.y + box.height;
  }
  await fits(page, where);
}

test('スコア出題の表示: 保持率と前回からの時間は見出しの下に大きく、今日の残りは問題カードの下に出す', async ({ page }) => {
  await page.goto('/');
  await seedBook(page, ONE({ hist: [0], hoursAgo: 5 * 24 }));
  await tab(page, '学習').click();
  await page.getByRole('button', { name: '始める' }).click();
  // 第 1 段階
  await expect(page.locator('.recall')).toHaveText(/^保持率 \d+%前回から 5 日$/);
  // 今週枠から出すかは乱数で決まる(最も新しい追加日の語なので、どちらもありうる)
  await expect(page.locator('main p.meta').first()).toHaveText(/^1 問目 ｜ 正答 0 ｜ 第 1 段階 ｜ (復習|今週の語)$/);
  await expect(page.getByText(/今日の残り/)).toHaveText('今日の残り 1 語');
  const size = (/** @type {string} */ sel) => page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(await size('.recall b')).toBeGreaterThan(await size('main p.meta'));
  await expectScoreLayout(page, '第 1 段階');
  // 第 2 段階の答える前と後
  await page.getByRole('button', { name: 'わかる', exact: true }).click();
  await expectScoreLayout(page, '第 2 段階');
  await page.locator('[data-action="pick"]').first().click();
  await expect(page.getByRole('button', { name: '次の問題 →' })).toBeVisible();
  await expectScoreLayout(page, '答えたあと');
  // カード形式: 今日の残りは、カードの下のボタンよりさらに下
  await seedBook(page, ONE({ hist: [0], hoursAgo: 5 * 24 }));
  await tab(page, '学習').click();
  await page.getByLabel('形式').selectOption('card');
  await page.getByRole('button', { name: '始める' }).click();
  await expectScoreLayout(page, 'カード');
  const next = await page.getByRole('button', { name: '次へ →' }).boundingBox();
  const left = await page.getByText(/今日の残り/).boundingBox();
  expect(left?.y).toBeGreaterThanOrEqual((next?.y ?? Infinity) + (next?.height ?? 0));
});

test('スコア出題の表示: 未回答の語・残り 0 語でも同じ並びで出し、スコア出題以外では出さない', async ({ page }) => {
  await page.goto('/');
  // 答えたばかりの語しか無い: 残り 0 の知らせも問題カードの下
  await seedBook(page, ONE({ hist: [1, 1, 1], hoursAgo: 3 }));
  await tab(page, '学習').click();
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.locator('.recall')).toHaveText(/^保持率 \d+%前回から 3 時間$/);
  await expect(page.locator('.todaydone')).toContainText('今日の残りは 0 語です');
  await expectScoreLayout(page, '残り 0 語');
  // まだ答えていない語
  await seedBook(page, ONE());
  await tab(page, '学習').click();
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.locator('.recall')).toHaveText('まだ回答なし');
  await expectScoreLayout(page, '未回答の語');
  // スコア出題以外には、どちらも無い(陽性対照: 上ではどちらも 1 つずつ出ている)
  await page.getByRole('button', { name: '中断' }).click();
  await page.getByRole('button', { name: 'やめて条件を変える' }).click();
  await page.getByLabel('出題する語').selectOption('few');
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.locator('.stem')).toHaveText('allocate');
  await expect(page.locator('.recall')).toHaveCount(0);
  await expect(page.getByText(/今日の残り/)).toHaveCount(0);
});

/**
 * 1 語だけの単語帳に、時刻つきの回答ログを付けたもの。
 * @param {{ self: 0 | 1, hist: 0 | 1, hoursAgo: number }[]} list 古い順
 * @returns {import('../../core/book.js').Book}
 */
const LOGGED = (list) => {
  const k = 'allocate|動';
  const log = list.map((e) => ({ t: new Date(Date.now() - e.hoursAgo * 3600_000).toISOString(), self: e.self, hist: e.hist, scheme: 'G-v2', P: null }));
  return { ...ONE(), records: { hist: { [k]: list.map((e) => e.hist) }, self: { [k]: list.map((e) => e.self) }, last: { [k]: log[log.length - 1].t }, log: { [k]: log } } };
};

/**
 * 1 問答えて、定着度の表示の [数字の行, 要因] を返す。
 * @param {Page} page
 * @param {'right' | 'wrong' | 'unknown'} how
 */
async function answerOnce(page, how) {
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.locator('.fix')).toHaveCount(0); // 答える前は出さない
  await page.getByRole('button', { name: how === 'unknown' ? 'わからない' : 'わかる', exact: true }).click();
  await expect(page.locator('[data-action="pick"]').first()).toBeVisible();
  await expect(page.locator('.fix')).toHaveCount(0);
  await (how === 'wrong' ? page.locator('[data-action="pick"][data-i="-1"]') : page.locator('.choice', { hasText: '割り当てる' })).click();
  await expect(page.locator('.fix')).toHaveCount(1);
  return [(await page.locator('.fixnum').innerText()).trim(), await page.locator('.cause').allInnerTexts()];
}

test('答えたあとに、定着度の増減のバーと要因を判定の下に出す', async ({ page }) => {
  await page.goto('/');
  /** @param {import('../../core/book.js').Book} book */
  const seed = async (book) => {
    await seedBook(page, book);
    await tab(page, '学習').click();
  };
  // 初めての回答で正解
  await seed(ONE());
  expect(await answerOnce(page, 'right')).toEqual(['0% → 90% +90', ['初回正解']]);
  await expectScoreLayout(page, '定着度');
  // バーの上がった分の幅が、数字の差と合う
  const ratio = await page.locator('.fixbar').evaluate((e) => /** @type {HTMLElement} */ (e.querySelector('.gain')).offsetWidth / /** @type {HTMLElement} */ (e).offsetWidth);
  expect(ratio).toBeCloseTo(0.9, 1);
  // わからない → 20 時間あけて正解
  await seed(LOGGED([{ self: 0, hist: 0, hoursAgo: 20 }]));
  expect(await answerOnce(page, 'right')).toEqual(['0% → 45% +45', ['間隔十分']]);
  // 1 時間しかあけずに 2 回続けて正解
  await seed(LOGGED([{ self: 0, hist: 0, hoursAgo: 21 }, { self: 1, hist: 1, hoursAgo: 1 }]));
  expect(await answerOnce(page, 'right')).toEqual(['45% → 73% +28', ['連続正解 2 回', '間隔不足']]);
  // 定着していた語を外す
  await seed(LOGGED([{ self: 1, hist: 1, hoursAgo: 100 }]));
  expect(await answerOnce(page, 'wrong')).toEqual(['90% → 0% −90', ['思い違い']]);
  await fits(page, '定着度(思い違い)');
  // 「わからない」が続く。記録は第 1 段階で済んでいるが、出すのは答えを見せるとき
  await seed(LOGGED([{ self: 0, hist: 0, hoursAgo: 30 }]));
  expect(await answerOnce(page, 'unknown')).toEqual(['0% → 0% ±0', ['わからない', '連続不正解 2 回']]);
  // 次の問題へ進むと消える
  await page.getByRole('button', { name: '次の問題 →' }).click();
  await expect(page.locator('.fix')).toHaveCount(0);
});

test('定着度はスコア出題以外でも同じ値で出し、カード形式では出さない', async ({ page }) => {
  await page.goto('/');
  for (const source of ['E-v1', 'few']) {
    await seedBook(page, ONE());
    await tab(page, '学習').click();
    await page.getByLabel('出題する語').selectOption(source);
    expect(await answerOnce(page, 'right'), source).toEqual(['0% → 90% +90', ['初回正解']]);
    await page.getByRole('button', { name: '中断' }).click();
    await page.getByRole('button', { name: 'やめて条件を変える' }).click();
  }
  await page.getByLabel('形式').selectOption('card');
  await page.getByRole('button', { name: '始める' }).click();
  await page.locator('[data-action="flip"]').click();
  await expect(page.locator('.back')).toBeVisible();
  await expect(page.locator('.fix')).toHaveCount(0);
});
