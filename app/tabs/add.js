// 追加タブ: 1 語ずつ手で足す欄・AI への依頼文(app/aiView.js)・まとめて貼り付ける取り込み(確認表。INV-2)。
// 取り込みは 貼り付け → 確認表を作る → 行ごとに選ぶ → 確定 の順でしか単語帳を変えない。
// 確認表の規則は Docs/20_ImportFormat.md §4、画面の規則は Docs/23_Screens.md §3。
// 混合の単語帳(?lang=all)では語を足さない(依頼文と取り込みの読み手が言語ごとに違うため)。代わりに、各言語の単語帳の追加タブを開くボタンを出す。

import { esc, actionOf, splitTags, foldOpen, bindFolds } from '../dom.js';
import { wordFields, readWordFields, posLine, formsHtml, jaHtml, headHtml, bindTyping } from '../wordForm.js';
import { addOneWord, importIntoBook } from '../../core/book.js';
import { parseImport } from '../../core/importFormat.js';
import { planImport, confirmPlan } from '../../core/importPlan.js';
import { aiHtml, bindAi, handleAiClick } from '../aiView.js';
import { LANG, BOOK_LANGS, pageHref } from '../lang.js';

/** @typedef {import('../dom.js').Ctx} Ctx */
/** @typedef {import('../../core/importPlan.js').Plan} Plan */
/** @typedef {import('../../core/importPlan.js').PlanRow} PlanRow */
/** @typedef {import('../../core/importPlan.js').Choices} Choices */
/** @typedef {import('../../core/importPlan.js').Conflict} Conflict */

/** 直前の結果(描き直しても残す) */
let message = '';
let isError = false;

/** 取り込み: 貼り付けた内容・既定・確認表・行ごとの選択(描き直しても残す) */
let pasted = '';
let exSrc = /** @type {'' | 'ai' | 'set'} */ ('');
let tagText = '';
let plan = /** @type {Plan | null} */ (null);
/** @type {Choices} */
let choices = {};
let importMsg = '';
let importIsError = false;

/** 行の種類の表示名 */
const ACTION_LABEL = /** @type {Record<PlanRow['action'], string>} */ ({
  add: '足す',
  merge: '既存の語に重ねる',
  same: '変更なし',
  join: '同じ語かも',
  ambiguous: '当て先を選ぶ',
  duplicate: '重複',
  error: '読めない行',
  skipped: '語ではない行',
});

/** 項目名の表示名 */
const FIELD_LABEL = /** @type {Record<string, string>} */ ({
  pos: '品詞', trans: '自他', ja: '意味', ex: '例文', exJa: '例文の和訳', note: '補足', kind: '種別', tags: 'タグ',
  gender: '性', case: '格支配', plural: '複数形', pres3: '3人称単数現在', past: '過去基本形', aux: '完了の助動詞', pp: '過去分詞',
  comp: '比較級', sup: '最上級', reading: '読み',
});

/**
 * 混合の単語帳の追加タブ。各言語の単語帳の追加タブへ移るボタンだけを出す。
 * @param {Ctx} ctx
 */
function renderMixed(ctx) {
  ctx.root.innerHTML = `<section class="panel" id="add-mixed"><h2>単語を追加</h2>
    <p class="hint">混合の単語帳には語を足せません。AI への依頼文と取り込みの読み方が言語ごとに違うので、語はそれぞれの言語の単語帳で足します。
      足した語は、こちらの学習にもそのまま出ます。</p>
    <div class="rowbtns left">${BOOK_LANGS.map((l) => `<a class="linkbtn primary" href="${pageHref(l.id, 'add')}">${esc(l.name)}の単語帳で追加</a>`).join('')}</div>
  </section>`;
  ctx.root.onclick = null;
}

/** @param {Ctx} ctx */
export function render(ctx) {
  if (ctx.mixed) return renderMixed(ctx);
  ctx.root.innerHTML = `
    ${foldOpen('add-panel')}
      <summary><h2>単語を追加</h2></summary>
      <form id="add-form" class="wordform">
        ${wordFields()}
        <div class="rowbtns"><button type="submit" class="primary">追加する</button></div>
      </form>
      <p class="msg${isError ? ' err' : ''}" role="status" id="add-msg">${esc(message)}</p>
    </details>
    ${aiHtml(ctx.book)}
    ${foldOpen('import-panel')}
      <summary><h2>まとめて取り込む</h2></summary>
      <p class="hint">AI の返答や表計算からのコピーを貼り付けるか、ファイルを選びます。
        1 行 1 語で「${LANG.columns.map((c) => c.label).join(' | ')}」の順。${importHint()}
        確認表で中身を確かめてから単語帳に入れます。</p>
      <div class="wordform">
        <div class="f"><label for="imp-text">貼り付ける内容</label><textarea id="imp-text" rows="6" spellcheck="false" placeholder="${esc(LANG.example)}">${esc(pasted)}</textarea></div>
        <div class="f"><label for="imp-file">ファイルから読む</label><input type="file" id="imp-file" accept=".txt,.json,.tsv,.md,text/plain,application/json"></div>
        <div class="two">
          <div class="f"><label for="imp-tags">全部の語に付けるタグ(読点・カンマ区切り)</label><input id="imp-tags" autocomplete="off" value="${esc(tagText)}"></div>
          <div class="f"><label for="imp-src">例文の出どころ</label><select id="imp-src">
            ${[['', '—'], ['ai', 'AI'], ['set', '教材セット']].map(([v, t]) => `<option value="${v}"${exSrc === v ? ' selected' : ''}>${t}</option>`).join('')}
          </select></div>
        </div>
      </div>
      <div class="rowbtns"><button type="button" data-action="plan"${plan ? '' : ' class="primary"'}>確認表を作る</button>
        <button type="button" data-action="example"${pasted ? ' disabled' : ''}>例を入れる</button></div>
      ${plan ? planHtml(plan) : ''}
      <p class="msg${importIsError ? ' err' : ''}" role="status" id="import-msg">${esc(importMsg)}</p>
    </details>`;
  bindFolds(ctx.root);
  bindTyping(ctx.root);
  bindAdd(ctx);
  bindAi(ctx);
  bindImport(ctx);
}

/**
 * 取り込みの説明の後半(品詞の括弧に添える印の書き方)。言語が宣言した項目の分だけ出す。
 * @returns {string}
 */
function importHint() {
  return [
    LANG.fields.includes('trans') ? '動詞の自他は品詞に「動(他)」「動(自)」「動(自他)」と添えます。' : '',
    LANG.fields.includes('case') ? '動詞の格支配は品詞に「動(4格)」「動(3格)」「動(自)」と添えます。性は der・die・das、変化は名詞なら複数形、動詞なら「fährt, fuhr, ist gefahren」です。' : '',
  ].join('');
}

/** @param {Ctx} ctx */
function bindAdd(ctx) {
  const form = /** @type {HTMLFormElement} */ (ctx.root.querySelector('#add-form'));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const input = readWordFields(form);
    await ctx.commit((book) => {
      const r = addOneWord(book, input, ctx.today, LANG);
      isError = !r.ok;
      if (!r.ok) {
        message = r.error;
        return null;
      }
      const undoLabel = `「${r.key.split('|')[0]}」を追加しました`;
      message = `${undoLabel}(単語帳の語数: ${r.book.words.length})` + (r.warnings.length ? '。' + r.warnings.join(' / ') : '');
      return { book: r.book, undoLabel };
    });
  };
}

/** @param {Ctx} ctx */
function bindImport(ctx) {
  const text = /** @type {HTMLTextAreaElement} */ (ctx.root.querySelector('#imp-text'));
  const tags = /** @type {HTMLInputElement} */ (ctx.root.querySelector('#imp-tags'));
  const src = /** @type {HTMLSelectElement} */ (ctx.root.querySelector('#imp-src'));
  const file = /** @type {HTMLInputElement} */ (ctx.root.querySelector('#imp-file'));
  // 入力を変えたら、作ってある確認表は古くなる(確定させない)。入力中の欄を描き直さないよう、確認表だけを外す
  const stale = () => {
    if (!plan) return;
    plan = null;
    choices = {};
    importMsg = '内容を変えたので、確認表を作り直してください';
    importIsError = false;
    ctx.root.querySelector('#plan')?.remove();
    ctx.root.querySelector('[data-action="plan"]')?.classList.add('primary');
    const msg = ctx.root.querySelector('#import-msg');
    if (msg) {
      msg.textContent = importMsg;
      msg.classList.remove('err');
    }
  };
  // 例を入れるのは空の欄にだけ(貼り付けた内容を例で消さない)
  const exampleBtn = /** @type {HTMLButtonElement} */ (ctx.root.querySelector('[data-action="example"]'));
  text.oninput = () => { pasted = text.value; exampleBtn.disabled = pasted !== ''; stale(); };
  tags.oninput = () => { tagText = tags.value; stale(); };
  src.onchange = () => { exSrc = /** @type {typeof exSrc} */ (src.value); stale(); };
  file.onchange = async () => {
    const f = file.files?.[0];
    if (!f) return;
    pasted = await f.text();
    plan = null;
    choices = {};
    importMsg = `「${f.name}」を読みました。確認表を作ってください`;
    importIsError = false;
    ctx.rerender();
  };

  ctx.root.onchange = (e) => {
    const el = e.target;
    if (!(el instanceof HTMLSelectElement) || el.dataset.ref === undefined || !plan) return;
    const ref = Number(el.dataset.ref);
    const v = el.value;
    const next = { ...choices };
    if (v === '') delete next[ref];
    else if (v.startsWith('t:')) next[ref] = { target: v.slice(2) };
    else next[ref] = /** @type {'skip' | 'overwrite' | 'sense' | 'extend' | 'add'} */ (v);
    choices = next;
  };

  ctx.root.onclick = async (e) => {
    if (await handleAiClick(ctx, e)) return;
    const act = actionOf(e)?.dataset.action;
    if (act === 'example' && !text.value) {
      text.value = LANG.example;
      text.dispatchEvent(new Event('input'));
      text.focus();
    } else if (act === 'plan') {
      pasted = text.value;
      tagText = tags.value;
      plan = planImport(ctx.book.words, parseImport(pasted, LANG), { exSrc: exSrc || undefined, tags: splitTags(tagText) });
      choices = {};
      importMsg = plan.fatal !== undefined ? '' : plan.rows.length ? '' : '語が見つかりませんでした';
      importIsError = false;
      ctx.rerender();
      ctx.root.querySelector('#plan')?.scrollIntoView({ block: 'start' });
    } else if (act === 'cancel-plan') {
      plan = null;
      choices = {};
      importMsg = '取り込みをやめました(単語帳は変えていません)';
      importIsError = false;
      ctx.rerender();
    } else if (act === 'confirm' && plan) {
      const p = plan;
      await ctx.commit((book) => {
        let r;
        try {
          r = importIntoBook(book, confirmPlan(p, choices), ctx.today);
        } catch (err) {
          importMsg = err instanceof Error ? err.message : String(err);
          importIsError = true;
          return null;
        }
        plan = null;
        choices = {};
        importIsError = false;
        if (!r.added && !r.updated) {
          importMsg = '取り込む語がありませんでした(単語帳は変えていません)';
          return null;
        }
        pasted = '';
        const undoLabel = `取り込みました(追加 ${r.added} 語・更新 ${r.updated} 語)`;
        importMsg = undoLabel + `。単語帳の語数: ${r.book.words.length}`;
        return { book: r.book, undoLabel };
      });
    }
  };
}

/**
 * 確認表の HTML。利用者の入力はすべて esc を通す。
 * @param {Plan} p
 * @returns {string}
 */
function planHtml(p) {
  if (p.fatal !== undefined) {
    return `<div id="plan"><p class="msg err">読めませんでした: ${esc(p.fatal)}</p></div>`;
  }
  const counts = /** @type {PlanRow['action'][]} */ (Object.keys(ACTION_LABEL))
    .filter((a) => p.counts[a])
    .map((a) => `${ACTION_LABEL[a]} ${p.counts[a]}`)
    .join(' ・ ');
  let h = `<div id="plan"><h2>確認表</h2>
    <p class="meta">形式 ${esc(p.format)} ・ ${counts || '行なし'}</p>`;
  if (p.warnings.length) h += `<ul class="warns">${p.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
  h += '<ul class="words plan">';
  for (const row of p.rows) h += rowHtml(row);
  h += `</ul>
    <p class="hint">確定するまで単語帳は変わりません。食い違う項目は、上書きを選んだ行だけ入力の値にします。
      意味だけが違うときは、別の意味として並べるか、既存の意味に足すかも選べます。</p>
    <div class="rowbtns"><button type="button" class="primary" data-action="confirm">確定して取り込む</button>
      <button type="button" data-action="cancel-plan">やめる</button></div></div>`;
  return h;
}

/**
 * @param {PlanRow} row
 * @returns {string}
 */
function rowHtml(row) {
  const w = row.word;
  let body = `<div><span class="act a-${row.action}">${ACTION_LABEL[row.action]}</span> `;
  body += w ? `<span class="en" lang="${LANG.htmlLang}">${headHtml(w)}</span> <span class="meta">${posLine(w)}</span>` : `<span class="meta">${row.ref} 行目</span>`;
  body += '</div>';
  if (w) {
    body += formsHtml(w, LANG);
    if (w.ja) body += `<div class="ja">${jaHtml(w.ja)}</div>`;
    if (w.ex) body += `<div class="ex" lang="${LANG.htmlLang}">${esc(w.ex)}</div>`;
    const sub = [w.exJa, w.note, ...(w.tags ?? []).map((t) => '#' + t)].filter(Boolean).map(esc).join(' ／ ');
    if (sub) body += `<div class="ex">${sub}</div>`;
  } else {
    body += `<div class="ex">${esc(row.raw)}</div>`;
  }
  if (row.action === 'join' && row.target) body += `<div class="meta">${row.targetRef} 行目の ${esc(keyLabel(row.target))} に当てる</div>`;
  else if (row.target && row.action !== 'duplicate') body += `<div class="meta">単語帳の ${esc(keyLabel(row.target))} に当てる</div>`;
  if (row.fills?.length) body += `<div class="meta">埋める項目: ${row.fills.map(fieldLabel).join('・')}</div>`;
  if (row.conflicts?.length) body += conflictsHtml(row.conflicts, row.action === 'join' ? `${row.targetRef} 行目` : '単語帳');
  for (const pv of row.previews ?? []) {
    body += `<div class="meta">${pv.ref === undefined ? '' : `${pv.ref} 行目の `}${esc(keyLabel(pv.target))} に当てると: ` +
      (pv.fills.length ? `埋める項目 ${pv.fills.map(fieldLabel).join('・')}` : '埋める項目なし') +
      (pv.conflicts.length ? ` ／ 食い違い ${pv.conflicts.map((c) => fieldLabel(c.field)).join('・')}(${pv.ref === undefined ? '単語帳' : `${pv.ref} 行目`}の値を残す)` : '') +
      '</div>';
  }
  if (row.message) body += `<div class="meta">${esc(row.message)}</div>`;
  if (row.warnings.length) body += `<div class="meta warn">注意: ${row.warnings.map(esc).join(' / ')}</div>`;

  const ops = selectHtml(row);
  return `<li class="word prow" data-ref="${row.ref}"><div class="body">${body}</div>${ops ? `<div class="ops">${ops}</div>` : ''}</li>`;
}

/**
 * 行ごとに選べることの選択欄。選べることの無い行は空。
 * @param {PlanRow} row
 * @returns {string}
 */
function selectHtml(row) {
  /** @type {[string, string][]} */
  let opts = [];
  if (row.action === 'add') opts = [['', '足す'], ['skip', '外す']];
  else if (row.action === 'merge') {
    opts = [['', '空欄だけ埋める']];
    if (row.conflicts?.some((c) => c.field === 'ja')) opts.push(['sense', '別の意味として追加(；で並べる)'], ['extend', '既存に意味を足す(、で足す)']);
    if (row.conflicts?.length) opts.push(['overwrite', '食い違いも上書き']);
    opts.push(['skip', '外す']);
  } else if (row.action === 'join') {
    opts = [['', `${row.targetRef} 行目に当てる`], ['add', '別の語として足す'], ['skip', '外す']];
  } else if (row.action === 'ambiguous') {
    const at = (/** @type {string} */ k) => {
      const ref = row.previews?.find((p) => p.target === k)?.ref;
      return `${ref === undefined ? '' : `${ref} 行目の `}${keyLabel(k)} に当てる`;
    };
    opts = [['', '取り込まない'], ...(row.candidates ?? []).map((k) => /** @type {[string, string]} */ ([`t:${k}`, at(k)])), ['add', '新しい語として足す']];
  }
  if (!opts.length) return '';
  const c = choices[row.ref];
  const cur = c === undefined ? '' : typeof c === 'object' ? `t:${c.target}` : c;
  const name = row.word?.en ?? String(row.ref);
  return `<select data-ref="${row.ref}" aria-label="${esc(name)}(${row.ref} 行目)の扱い">${opts
    .map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
}

/**
 * @param {Conflict[]} conflicts
 * @param {string} where 当て先の呼び名(「単語帳」、入力の先の行なら「1 行目」)
 * @returns {string}
 */
function conflictsHtml(conflicts, where) {
  return `<div class="meta">食い違い(既定では${esc(where)}の値を残す):</div><ul class="conf">${conflicts
    .map((c) => `<li>${fieldLabel(c.field)}: ${esc(where)}「${esc(c.current)}」 ／ ${where === '単語帳' ? '入力' : 'この行'}「${esc(c.incoming)}」</li>`).join('')}</ul>`;
}

/** @param {string} f */
function fieldLabel(f) {
  return esc(FIELD_LABEL[f] ?? f);
}

/**
 * 語の鍵(見出し語|品詞)の表示。
 * @param {string} k
 * @returns {string}
 */
function keyLabel(k) {
  const i = k.lastIndexOf('|');
  const en = i < 0 ? k : k.slice(0, i);
  const pos = i < 0 ? '' : k.slice(i + 1);
  return pos ? `${en}(${pos})` : en;
}
