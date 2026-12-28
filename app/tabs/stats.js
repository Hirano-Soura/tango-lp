// 記録タブ: 語ごとの正誤・思い違いの集計、並べ替え、CSV の保存(Docs/21_Quiz.md §6)。
// 混合の単語帳(?lang=all)では全言語の語を並べ、言語の列を足す(CSV にも言語の列を足す。core/review.js の statsCsv)。

import { esc, actionOf, download } from '../dom.js';
import { allStats, sortStats, statsCsv, firstDates } from '../../core/review.js';
import { answersCsv } from '../../core/answerRows.js';
import { sessionsOf } from '../../core/book.js';
import { transBadge, jaHtml, headHtml, posChips } from '../wordForm.js';
import { PAGE } from '../lang.js';
import { countBoxes, unreadNote } from '../todayCount.js';
import { SCORE_SCHEMES, DEFAULT_SCHEME, isScoreScheme, scoreOf } from '../../core/scoreOrder.js';

/** @typedef {import('../dom.js').Ctx} Ctx */
/** @typedef {import('../../core/review.js').StatSort} StatSort */

/** @type {Record<StatSort, string>} */
const SORT = { mis: '思い違いが多い順', wrong: '誤答が多い順', few: '回答が少ない順', date: '追加日の新しい順' };
/** @type {StatSort} */
let sortBy = 'mis';
let onlyAnswered = true;

/** @param {number | null} x */
const pct = (x) => (x == null ? '—' : Math.round(x * 1000) / 10 + '%');

/** @param {Ctx} ctx */
export function render(ctx) {
  const { book } = ctx;
  const dates = firstDates(sessionsOf(book));
  const all = allStats(book.words, book.records, new Set(book.starred));
  const answered = all.filter((s) => s.n > 0);
  const total = answered.reduce((n, s) => n + s.n, 0);
  const correct = answered.reduce((n, s) => n + s.correct, 0);
  const mis = answered.reduce((n, s) => n + s.mis, 0);
  const said = answered.reduce((n, s) => n + s.said, 0);
  const rows = sortStats(onlyAnswered ? answered : all, sortBy, dates);
  // 保持率 R̂ は、学習タブで選んでいるスコア出題の方式(選んでいなければ既定)で計算する(Docs/21_Quiz.md §8)
  const schemeId = isScoreScheme(ctx.settings.studySource) ? ctx.settings.studySource : DEFAULT_SCHEME;
  const now = Date.now();
  const recall = (/** @type {import('../../core/review.js').Stat} */ s) => scoreOf(book, s.w, SCORE_SCHEMES[schemeId], now).R;

  const day = ctx.todayCount;
  let h = `<h2 class="sumhead">今日</h2>
  <div class="sumgrid today" id="sum-today">${countBoxes(day)}</div>
  <p class="meta sumnote">${esc(day.scope)}の合計です。今日答えたあとに単語帳から消した語も数えます。${unreadNote(day)}</p>
  <h2 class="sumhead">これまで</h2>
  <div class="sumgrid" id="sum-all">
    <div class="sumbox"><b>${book.words.length}</b><span>単語帳の語数</span></div>
    <div class="sumbox"><b>${answered.length}</b><span>回答した語</span></div>
    <div class="sumbox"><b>${total}</b><span>回答数(今の単語帳の語)</span></div>
    <div class="sumbox"><b>${pct(total ? correct / total : null)}</b><span>正答率</span></div>
    <div class="sumbox${mis ? ' warn' : ''}"><b>${mis}</b><span>思い違い(率 ${pct(said ? mis / said : null)})</span></div>
  </div>
  <div class="toolrow">
    ${Object.entries(SORT).map(([k, l]) => `<button class="${sortBy === k ? 'on' : ''}" data-action="sort" data-v="${k}">${l}</button>`).join('')}
    <button class="${onlyAnswered ? 'on' : ''}" data-action="scope">回答した語だけ</button>
    <button data-action="csv"${all.length ? '' : ' disabled'}>CSV を保存</button>
    <button data-action="answers">回答の履歴を CSV で保存</button>
  </div>
  <p class="meta">回答の履歴は 1 回答 1 行です(単語・日付・結果)。結果は、ok =「わかる」で正解、mis =「わかる」で不正解、no =「わからない」。</p>
  <p class="msg err" id="answers-msg" role="alert" hidden></p>`;
  if (!rows.length) {
    h += `<p class="empty">${all.length ? 'まだ回答した語がありません。学習タブで解くと、ここに記録が出ます。' : '単語帳が空です。'}</p>`;
  } else {
    h += `<div class="tablewrap"><table><thead><tr>${ctx.mixed ? '<th>言語</th>' : ''}<th>見出し語</th><th>回答</th><th>正答率</th><th>思い違い</th><th>保持率</th><th>直近の正誤</th></tr></thead><tbody>`;
    for (const s of rows) {
      const hist = s.pairs.slice(-10).map((p) => `<i class="${p.ok ? 'o' : 'x'}${p.self === false ? ' u' : ''}">${p.ok ? '○' : '×'}</i>`).join('');
      const lang = ctx.langOf(s.w);
      h += `<tr data-key="${esc(s.key)}">${ctx.mixed ? `<td><span class="langmark" title="${esc(lang.name)}">${esc(lang.short)}</span></td>` : ''}<td><span class="en" lang="${lang.htmlLang}">${s.starred ? '<span class="star on">★</span>' : ''}${headHtml(s.w)}</span>
        <div class="meta">${posChips(s.w)}${transBadge(s.w)} ${jaHtml(s.w.ja)}${s.often ? ' ・ <span class="ng">よく間違える</span>' : ''}</div></td>
        <td>${s.n}</td><td>${pct(s.acc)}</td><td${s.mis ? ' class="mb"' : ''}>${s.mis}${s.said ? ` / ${s.said}` : ''}</td>
        <td>${pct(recall(s))}</td><td class="hist">${hist}</td></tr>`;
    }
    h += `</tbody></table></div><p class="meta">思い違い = 「わかる」と申告して外した回数 / 「わかる」と申告した回数。薄い × は「わからない」と申告した回答。保持率 = 今どれだけ覚えているかの推定値。答えてから時間がたつと下がる(${esc(SCORE_SCHEMES[schemeId].label)}の設定で計算)。</p>`;
  }
  ctx.root.innerHTML = h;
  ctx.root.onclick = (e) => {
    const el = actionOf(e);
    if (!el) return;
    if (el.dataset.action === 'sort') sortBy = /** @type {StatSort} */ (el.dataset.v);
    if (el.dataset.action === 'scope') onlyAnswered = !onlyAnswered;
    if (el.dataset.action === 'answers') {
      saveAnswers(ctx);
      return;
    }
    if (el.dataset.action === 'csv') {
      // Excel で文字化けしないよう、BOM はファイルに書き出すここで付ける
      // 混合の単語帳は、ファイル名にページの名前を入れ、言語の列を足す
      const langOf = ctx.mixed ? (/** @type {import('../../core/review.js').Stat} */ s) => ctx.langOf(s.w).name : undefined;
      download(`tango-drill_記録_${ctx.mixed ? PAGE.id + '_' : ''}${ctx.today}.csv`, String.fromCharCode(0xfeff) + statsCsv(rows.length ? rows : all, dates, langOf), 'text/csv');
      return;
    }
    ctx.rerender();
  };
}

/**
 * 回答の履歴(1 回答 1 行)を CSV で保存する。1 つの言語の単語帳ではその言語、混合では全言語の分。
 * @param {Ctx} ctx
 */
async function saveAnswers(ctx) {
  const msg = /** @type {HTMLElement} */ (ctx.root.querySelector('#answers-msg'));
  msg.hidden = true;
  try {
    const rows = await ctx.answerRows();
    if (!rows.length) throw new Error('まだ回答がありません');
    download(`tango-drill_回答の履歴_${PAGE.id}_${ctx.today}.csv`, String.fromCharCode(0xfeff) + answersCsv(rows), 'text/csv');
  } catch (e) {
    msg.textContent = '保存できませんでした: ' + (e instanceof Error ? e.message : String(e));
    msg.hidden = false;
  }
}
