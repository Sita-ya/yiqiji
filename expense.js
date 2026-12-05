/* =====================================================================
 * 一起記 — 新增／編輯帳目（底部抽屜）
 * 欄位順序：金額 → 名稱 → 誰付的 → 怎麼分 → 分類／日期／備註（預設收合）
 * ===================================================================== */
'use strict';

function blankForm(ledger, categoryId) {
  const ids = ledger ? ledger.memberIds : [];
  const me = ledger ? Q.me(ledger) : null;
  return {
    ledgerId: ledger ? ledger.id : '',
    expr: '',
    currency: 'TWD',
    title: '',
    payMode: 'single',
    payerId: me && ids.includes(me) ? me : ids[0] || '',
    payers: {},
    splitMode: 'equal',
    equalIds: [...ids],
    exact: {},
    weights: Object.fromEntries(ids.map((id) => [id, 1])),
    items: [],
    adjustments: [],
    categoryId,
    date: todayStr(),
    note: '',
    tags: [],
  };
}

function applySplit(f, split) {
  const c = JSON.parse(JSON.stringify(split));
  if (c.mode === 'equal') return { ...f, splitMode: 'equal', equalIds: c.memberIds };
  if (c.mode === 'exact') return { ...f, splitMode: 'exact', exact: Object.fromEntries(c.amounts.map((a) => [a.memberId, a.amount])) };
  if (c.mode === 'shares') return { ...f, splitMode: 'shares', weights: Object.fromEntries(c.weights.map((w) => [w.memberId, w.weight])) };
  return { ...f, splitMode: 'items', items: c.items, adjustments: c.adjustments };
}

function applyPaidBy(f, paidBy) {
  if (paidBy.kind === 'fund') return { ...f, payMode: 'fund' };
  if (paidBy.payers.length === 1) return { ...f, payMode: 'single', payerId: paidBy.payers[0].memberId };
  return { ...f, payMode: 'multi', payers: Object.fromEntries(paidBy.payers.map((p) => [p.memberId, p.amount])) };
}

function splitMemberIds(split) {
  if (split.mode === 'equal') return split.memberIds;
  if (split.mode === 'exact') return split.amounts.map((a) => a.memberId);
  if (split.mode === 'shares') return split.weights.map((w) => w.memberId);
  return split.items.flatMap((i) => i.memberIds);
}

/** req: { ledgerId?, expenseId?, templateId?, fund? } */
function openExpense(req) {
  const cats = Q.categories();
  let form;
  let editingId = null;
  const e = req.expenseId ? D.expenses.find((x) => x.id === req.expenseId) : null;
  if (e) {
    editingId = e.id;
    form = blankForm(Q.ledger(e.ledgerId), e.categoryId);
    form = { ...form, expr: String(e.originalAmount), currency: e.currency, title: e.title, date: e.date, note: e.note || '', tags: [...e.tags] };
    form = applySplit(applyPaidBy(form, e.paidBy), e.split);
  } else {
    const tpl = req.templateId ? D.templates.find((t) => t.id === req.templateId) : null;
    const ledger = Q.ledger(req.ledgerId || (tpl && tpl.ledgerId)) || D.ledgers.filter((l) => !l.archived).slice(-1)[0];
    form = blankForm(ledger, (tpl && tpl.categoryId) || (cats[0] && cats[0].id));
    if (tpl && ledger) {
      form.title = tpl.title || tpl.name;
      if (tpl.defaultAmount) form.expr = String(tpl.defaultAmount);
      const valid = (ids) => ids.every((id) => ledger.memberIds.includes(id));
      if (tpl.paidBy && (tpl.paidBy.kind === 'fund' ? ledger.fund && ledger.fund.enabled : valid(tpl.paidBy.payers.map((p) => p.memberId)))) form = applyPaidBy(form, tpl.paidBy);
      if (tpl.split && valid(splitMemberIds(tpl.split))) form = applySplit(form, tpl.split);
    }
    if (req.fund && ledger && ledger.fund && ledger.fund.enabled) form.payMode = 'fund';
  }
  openSheet({ type: 'expense', editingId, form, padOpen: !editingId && !form.expr, fundDecision: null, itemQuery: '', savedCount: 0, detailsOpen: false });
}

/** 依表單算出金額、分攤、付款人與錯誤訊息 */
function expenseCalc(s) {
  const f = s.form;
  const ledger = Q.ledger(f.ledgerId);
  if (!ledger) return { ledger: null };
  const order = ledger.memberIds;
  const rateObj = ledger.foreignCurrencies.find((c) => c.code === f.currency);
  const rate = rateObj ? rateObj.rateToBase : 1;
  const original = evaluateLoose(f.expr) || 0;
  const enteredAmount = f.currency === 'TWD' ? Math.round(original) : toBase(original, rate);
  const itemsSum = f.splitMode === 'items' ? itemsTotal(f.items, f.adjustments, order) : 0;
  const amount = f.splitMode === 'items' && enteredAmount === 0 ? itemsSum : enteredAmount;

  let split;
  if (f.splitMode === 'equal') split = { mode: 'equal', memberIds: order.filter((id) => f.equalIds.includes(id)) };
  else if (f.splitMode === 'exact') split = { mode: 'exact', amounts: order.filter((id) => f.exact[id]).map((id) => ({ memberId: id, amount: f.exact[id] })) };
  else if (f.splitMode === 'shares') split = { mode: 'shares', weights: order.filter((id) => f.weights[id] > 0).map((id) => ({ memberId: id, weight: f.weights[id] })) };
  else split = { mode: 'items', items: f.items, adjustments: f.adjustments };

  const splitError = validateSplit(amount, split, order);
  const shares = !splitError && amount !== 0 ? computeShares(amount, split, order) : [];

  const paidBy =
    f.payMode === 'fund'
      ? { kind: 'fund' }
      : f.payMode === 'single'
        ? { kind: 'members', payers: [{ memberId: f.payerId, amount }] }
        : { kind: 'members', payers: order.filter((id) => f.payers[id]).map((id) => ({ memberId: id, amount: f.payers[id] })) };
  const multiSum = Object.values(f.payers).reduce((t, v) => t + (v || 0), 0);
  const payError =
    f.payMode === 'multi' && multiSum !== amount
      ? multiSum < amount
        ? `付款金額還差 ${amount - multiSum} 元`
        : `付款金額超出 ${multiSum - amount} 元`
      : f.payMode === 'single' && !f.payerId
        ? '請選擇付款人'
        : null;

  const fundEnabled = !!(ledger.fund && ledger.fund.enabled);
  const fundStats = fundEnabled ? computeFundStats(ledger, D.expenses.filter((e) => e.id !== s.editingId), D.settlements) : null;
  const fundShort = f.payMode === 'fund' && fundStats && amount > fundStats.balance ? amount - Math.max(0, fundStats.balance) : 0;
  const error = amount <= 0 ? '請輸入金額' : splitError || payError;
  return { ledger, order, rate, original, enteredAmount, itemsSum, amount, split, splitError, shares, paidBy, payError, multiSum, fundEnabled, fundStats, fundShort, error };
}

const NUMPAD_KEYS = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '.', '0', '⌫', '+', '(', ')', 'C', '✓'];

function prettyExpr(expr) {
  return expr.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
}

SHEETS.expense = () => {
  const s = UI.sheet;
  const f = s.form;
  const c = expenseCalc(s);
  if (!c.ledger) return viewSheet({ title: '新增帳目', body: html`<p class="muted">請先建立一個群組。</p>` });
  const { ledger, order } = c;
  const me = Q.me(ledger);
  const editing = s.editingId ? D.expenses.find((e) => e.id === s.editingId) : null;
  const involved = new Set(editing ? editing.shares.map((x) => x.memberId) : []);
  if (editing && editing.paidBy.kind === 'members') editing.paidBy.payers.forEach((p) => involved.add(p.memberId));
  const members = order.map(Q.member).filter((m) => m && (!m.archived || involved.has(m.id)));
  const pickable = Q.sortByUsage(members, Q.ledgerExpenses(ledger.id));
  const cats = Q.categories();
  const cat = Q.category(f.categoryId);
  if (f.categoryId && !cats.some((x) => x.id === f.categoryId) && cat) {
    // 別人記的帳用的是他的分類：換成我名單裡同名的分類（有的話）
    const same = cats.find((x) => x.name === cat.name);
    if (same) f.categoryId = same.id;
  }
  const currencies = ['TWD', ...ledger.foreignCurrencies.map((x) => x.code)];
  const activeLedgers = D.ledgers.filter((l) => !l.archived || l.id === ledger.id);
  const blocked = !!c.error || (c.fundShort > 0 && !!s.fundDecision);
  const endsWithOp = f.expr === '' || /[+\-*/(]$/.test(f.expr);

  const amountBlock = html`<div class="stack tight">
    ${currencies.length > 1 ? html`<div class="chips">${currencies.map((x) => html`<button type="button" class="chip text ${f.currency === x ? 'on' : ''}" data-act="ex_currency" data-v="${x}">${x === 'TWD' ? '台幣 TWD' : x}</button>`)}</div>` : ''}
    <div class="amount-display ${s.padOpen ? 'focus' : ''}" data-act="ex_pad" role="button" aria-label="輸入金額">
      <div class="expr">${isExpression(f.expr) ? prettyExpr(f.expr) : f.currency !== 'TWD' ? f.currency : '金額'}</div>
      <div class="value num">${f.currency === 'TWD' ? money(f.splitMode === 'items' && !f.expr ? c.itemsSum : Math.round(c.original)) : foreignMoney(c.original, f.currency)}</div>
      ${f.currency !== 'TWD' ? html`<div class="small muted">≈ <span class="num">${money(c.enteredAmount)}</span>（匯率 ${c.rate}）</div>` : ''}
    </div>
    ${
      s.padOpen
        ? html`<div class="stack tight expand">
            ${D.settings.quickAmounts.length ? html`<div class="quick-amounts">${D.settings.quickAmounts.map((a) => html`<button type="button" class="chip text num" data-act="ex_quick" data-v="${a}" data-append="${endsWithOp ? 1 : 0}">${a.toLocaleString('en-US')}</button>`)}</div>` : ''}
            <div class="numpad">${NUMPAD_KEYS.map(
              (k) => html`<button type="button" class="${k === '✓' ? 'ok' : /[÷×−+()C]/.test(k) ? 'op' : ''}" data-act="ex_key" data-k="${k}" aria-label="${k === '⌫' ? '刪除' : k === '✓' ? '完成' : k}">${k === '⌫' ? icon('backspace', 22) : k === '✓' ? '完成' : k}</button>`,
            )}</div>
          </div>`
        : ''
    }
  </div>`;

  const payBlock = html`<div class="field"><span>誰付的</span>
    <div class="chips">
      ${pickable.map((m) => html`<button type="button" class="chip ${f.payMode === 'single' && f.payerId === m.id ? 'on' : ''}" data-act="ex_payer" data-id="${m.id}">${avatar(m, 26)}${m.id === me ? `${m.name}（我）` : m.name}</button>`)}
      <button type="button" class="chip text ${f.payMode === 'multi' ? 'on' : ''}" data-act="ex_payMode" data-v="multi">👥 多人合付</button>
      ${c.fundEnabled ? html`<button type="button" class="chip ${f.payMode === 'fund' ? 'on' : ''}" style="${f.payMode === 'fund' ? 'background:var(--tea)' : ''}" data-act="ex_payMode" data-v="fund">${fundAvatar(26)}公基金支付</button>` : ''}
    </div>
    ${
      f.payMode === 'multi'
        ? html`<div class="card flat stack tight expand">${members.map(
            (m) => html`<div class="row">${avatar(m, 28)}<span class="grow">${m.name}</span>${numInput({ fid: 'pay-' + m.id, act: 'ex_multi', value: f.payers[m.id], cls: 'sm', style: 'width:110px', extra: `data-id="${m.id}"` })}</div>`,
          )}<div class="small b ${c.payError ? 'warn-text' : 'pos'}" style="text-align:right">${c.payError || '金額相符 ✓'}</div></div>`
        : ''
    }
    ${f.payMode === 'fund' && c.fundStats ? html`<div class="small muted">公基金目前餘額 <span class="num">${money(c.fundStats.balance)}</span></div>` : ''}
    ${
      c.fundShort > 0
        ? html`<div class="notice stack tight expand">
            <div class="row">${icon('warning', 20)}<span>公基金餘額不足，還差 ${money(c.fundShort)}。</span></div>
            ${
              !s.fundDecision
                ? html`<div class="row wrap"><button class="btn sm" type="button" data-act="ex_fundSplit">拆成「公基金＋代墊」</button>
                    <span class="tiny muted">或直接按「記下來」，仍全額由公基金支付</span></div>`
                : html`<div class="stack tight">
                    <div class="small">公基金付 <b class="num">${money(Math.max(0, c.fundStats.balance))}</b> ＋ 由
                      <select class="input sm" style="width:auto;display:inline-block;margin:0 6px" data-change="ex_fundPayer">${members.map((m) => html`<option value="${m.id}" ${m.id === s.fundDecision.payerId ? 'selected' : ''}>${m.name}</option>`)}</select>
                      代墊 <b class="num">${money(c.fundShort)}</b></div>
                    <div class="row"><button class="btn sm" type="button" data-act="ex_fundCancel">取消</button>
                      <button class="btn sm primary" type="button" data-act="ex_fundConfirm" ${c.splitError ? 'disabled' : ''}>確認拆分並記下</button></div>
                  </div>`
            }
          </div>`
        : ''
    }
  </div>`;

  let splitBody = '';
  if (f.splitMode === 'equal') {
    splitBody = html`<div class="stack tight mt">
      ${memberChips('ex_equal', pickable, f.equalIds)}
      <div class="row wrap"><button type="button" class="btn sm ghost" data-act="ex_equalAll">全選</button>
        ${D.presets.filter((p) => p.memberIds.some((id) => order.includes(id))).map((p) => html`<button type="button" class="btn sm ghost" data-act="ex_equalPreset" data-id="${p.id}">${p.name}</button>`)}</div>
    </div>`;
  } else if (f.splitMode === 'exact') {
    const remaining = c.amount - members.reduce((t, m) => t + (f.exact[m.id] || 0), 0);
    const others = members.filter((m) => !f.exact[m.id]);
    splitBody = html`<div class="stack tight mt">
      ${members.map((m) => html`<div class="row">${avatar(m, 28)}<span class="grow">${m.name}</span>${numInput({ fid: 'ex-' + m.id, act: 'ex_exact', value: f.exact[m.id], cls: 'sm', style: 'width:110px', extra: `data-id="${m.id}"` })}</div>`)}
      <div class="row between wrap">
        <span class="small b ${remaining === 0 ? 'pos' : 'warn-text'}">${remaining === 0 ? '已全部分配 ✓' : remaining > 0 ? `還剩 ${remaining} 元未分配` : `超出 ${-remaining} 元`}</span>
        ${remaining > 0 && others.length ? html`<button type="button" class="btn sm" data-act="ex_exactRest">剩下的由其餘人均分</button>` : ''}
      </div></div>`;
  } else if (f.splitMode === 'shares') {
    splitBody = html`<div class="stack tight mt">
      ${members.map((m) => {
        const w = f.weights[m.id] || 0;
        const sh = c.shares.find((x) => x.memberId === m.id);
        return html`<div class="row">${avatar(m, 28)}<span class="grow">${m.name}</span>
          <button type="button" class="icon-btn" aria-label="減少 ${m.name} 的份數" data-act="ex_weight" data-id="${m.id}" data-d="-0.5">${icon('minus', 16)}</button>
          <span class="num" style="width:40px;text-align:center">${w}</span>
          <button type="button" class="icon-btn" aria-label="增加 ${m.name} 的份數" data-act="ex_weight" data-id="${m.id}" data-d="0.5">${icon('plus', 16)}</button>
          <span class="num small" style="width:70px;text-align:right">${money(sh ? sh.amount : 0, { prefix: false })}</span></div>`;
      })}
      <p class="tiny muted">份數以 0.5 為單位，例如大人 1 份、小孩 0.5 份。</p></div>`;
  } else {
    splitBody = itemsEditor(s, c, members);
  }

  const detailsSummary = `${cat ? cat.emoji + ' ' + cat.name : ''} · ${f.date === todayStr() ? '今天' : f.date}${f.note ? ' · 有備註' : ''}${f.tags.length ? ' · ' + f.tags.join(' ') : ''}`;

  const body = html`<div class="stack loose">
    ${
      !editing && activeLedgers.length > 1
        ? html`<select class="input sm ledger-select" data-change="ex_ledger" aria-label="帳本">${activeLedgers.map((l) => html`<option value="${l.id}" ${l.id === ledger.id ? 'selected' : ''}>📒 ${l.name}</option>`)}</select>`
        : ''
    }
    ${amountBlock}
    <input class="input" data-fid="ex-title" data-input="ex_title" maxlength="40" value="${f.title}" placeholder="名稱（例如：${cat && cat.name === '交通' ? '高鐵票' : '晚餐'}）">
    ${payBlock}
    <div class="field"><span>怎麼分</span>
      ${segment('ex_splitMode', f.splitMode, [
        { value: 'equal', label: '均分' },
        { value: 'exact', label: '指定金額' },
        { value: 'shares', label: '按份數' },
        { value: 'items', label: '逐項明細' },
      ])}
      <div class="expand">${splitBody}</div>
    </div>
    ${c.shares.length ? html`<div class="field"><span>每人負擔</span>${sharePreview(c.shares)}</div>` : ''}
    <div class="card flat" style="padding:4px 14px">
      <button type="button" class="collapse-head" data-act="ex_details" aria-expanded="${s.detailsOpen}">${icon(s.detailsOpen ? 'down' : 'right', 18)}<span>${detailsSummary}</span></button>
      ${
        s.detailsOpen
          ? html`<div class="stack expand" style="padding-bottom:12px">
              <div class="chips">${cats.map((x) => html`<button type="button" class="chip text ${f.categoryId === x.id ? 'on' : ''}" data-act="ex_cat" data-id="${x.id}">${x.emoji} ${x.name}</button>`)}</div>
              <input class="input" type="date" data-change="ex_date" value="${f.date}" aria-label="日期">
              <textarea class="input" data-fid="ex-note" data-input="ex_note" placeholder="備註">${f.note}</textarea>
              <div class="chips">
                ${[...new Set([...D.settings.tags, ...f.tags])].map((t) => html`<button type="button" class="chip text ${f.tags.includes(t) ? 'on' : ''}" data-act="ex_tag" data-v="${t}">${t}</button>`)}
                <button type="button" class="chip text" data-act="ex_newTag">＋ 標籤</button>
              </div>
            </div>`
          : ''
      }
    </div>
    ${
      editing
        ? html`<div class="row wrap"><button class="btn sm" type="button" data-act="ex_saveTemplate">${icon('save', 16)} 存為模板</button>
            <button class="btn sm rose" type="button" data-act="ex_delete">${icon('trash', 16)} 刪除</button></div>`
        : ''
    }
  </div>`;

  const footer = html`<div class="stack tight">
    ${c.error && c.amount > 0 ? html`<div class="small warn-text center b">${c.error}</div>` : ''}
    <div class="row">
      ${editing ? '' : html`<button class="btn" data-act="ex_submit" data-again="1" ${blocked ? 'disabled' : ''}>再記一筆</button>`}
      <button class="btn primary grow lg" data-act="ex_submit" ${blocked ? 'disabled' : ''}>${editing ? '儲存' : '記下來'}</button>
    </div></div>`;

  return viewSheet({ title: editing ? '編輯帳目' : s.savedCount ? `再記一筆（已記 ${s.savedCount} 筆）` : '新增帳目', body, footer, key: 'expense' });
};

function itemsEditor(s, c, members) {
  const f = s.form;
  const b = itemsBreakdown(f.items, f.adjustments, c.order);
  const total = Math.round(b.grandTotalCents / 100);
  const diff = c.enteredAmount - total;
  const q = s.itemQuery.trim();
  const suggestions = [...D.frequentItems].sort((x, y) => y.usageCount - x.usageCount).filter((x) => !q || x.name.includes(q)).slice(0, 8);
  return html`<div class="stack mt">
    ${f.items.map((item) => {
      const known = D.frequentItems.some((x) => x.name === item.name.trim());
      return html`<div class="card flat stack tight" style="padding:10px">
        <div class="item-row">
          <input class="input sm" data-fid="it-name-${item.id}" data-input="ex_itemName" data-change="ex_itemNameDone" data-id="${item.id}" value="${item.name}" placeholder="品項名稱" aria-label="品項名稱">
          ${numInput({ fid: 'it-price-' + item.id, act: 'ex_itemPrice', value: item.unitPrice, cls: 'sm', decimal: true, label: '單價', extra: `data-id="${item.id}"` })}
          ${numInput({ fid: 'it-qty-' + item.id, act: 'ex_itemQty', value: item.quantity, cls: 'sm', label: '數量', extra: `data-id="${item.id}"` })}
          <button type="button" class="icon-btn plain" aria-label="刪除品項" data-act="ex_itemDel" data-id="${item.id}">${icon('trash', 18)}</button>
        </div>
        <div class="chips">${members.map((m) => {
          const on = item.memberIds.includes(m.id);
          return html`<button type="button" class="chip ${on ? 'on' : 'off'}" style="min-height:30px;font-size:.8rem" data-act="ex_itemMember" data-id="${item.id}" data-m="${m.id}">${avatar(m, 20)}${m.name}</button>`;
        })}</div>
        ${item.name.trim() && item.unitPrice > 0 && !known ? html`<button type="button" class="btn sm ghost" style="align-self:flex-start" data-act="ex_itemFav" data-id="${item.id}">${icon('star', 16)} 要加入常用商品嗎？</button>` : ''}
      </div>`;
    })}
    <div class="tiny muted">欄位：名稱｜單價｜數量。品項指定一人＝個人負擔；指定多人＝這幾人均攤。</div>
    <div class="row wrap">
      <button type="button" class="btn sm" data-act="ex_itemAdd">${icon('plus', 16)} 品項</button>
      ${D.frequentItems.length ? html`<input class="input sm grow" style="min-width:120px" data-fid="it-q" data-input="ex_itemQuery" value="${s.itemQuery}" placeholder="搜尋常用商品">` : ''}
    </div>
    ${suggestions.length ? html`<div class="chips">${suggestions.map((x) => html`<button type="button" class="chip text" style="background:var(--primary-light)" data-act="ex_itemFromFav" data-id="${x.id}">${x.name} <span class="num tiny">$${x.price}</span></button>`)}</div>` : ''}
    <div class="stack tight">
      <span class="b small">調整項（服務費、稅、運費、折扣）</span>
      ${f.adjustments.map((a) => {
        const out = b.adjustments.find((x) => x.id === a.id);
        return html`<div class="card flat stack tight" style="padding:10px;background:var(--tea-bg)">
          <div class="row">
            <input class="input sm grow" data-fid="adj-l-${a.id}" data-input="ex_adjLabel" data-id="${a.id}" value="${a.label}" aria-label="調整項名稱">
            ${numInput({ fid: 'adj-v-' + a.id, act: 'ex_adjValue', value: a.value, cls: 'sm', decimal: true, style: 'width:80px', label: '數值', extra: `data-id="${a.id}"` })}
            <select class="input sm" style="width:64px" data-change="ex_adjType" data-id="${a.id}" aria-label="單位"><option value="percent" ${a.type === 'percent' ? 'selected' : ''}>%</option><option value="fixed" ${a.type === 'fixed' ? 'selected' : ''}>元</option></select>
            <button type="button" class="icon-btn plain" aria-label="刪除調整項" data-act="ex_adjDel" data-id="${a.id}">${icon('trash', 18)}</button>
          </div>
          <div class="row">
            <select class="input sm grow" data-change="ex_adjDist" data-id="${a.id}" aria-label="分配方式"><option value="proportional" ${a.distribute === 'proportional' ? 'selected' : ''}>依各人小計比例分</option><option value="equal" ${a.distribute === 'equal' ? 'selected' : ''}>全員均分</option></select>
            <span class="num small" style="min-width:70px;text-align:right">${money(Math.round((out ? out.cents : 0) / 100), { sign: true })}</span>
          </div></div>`;
      })}
      <div class="chips">
        <button type="button" class="chip text" data-act="ex_adjAdd" data-k="service">＋ 服務費 10%</button>
        <button type="button" class="chip text" data-act="ex_adjAdd" data-k="ship">＋ 運費</button>
        <button type="button" class="chip text" data-act="ex_adjAdd" data-k="discount">＋ 折扣</button>
        <button type="button" class="chip text" data-act="ex_adjAdd" data-k="tax">＋ 稅 5%</button>
      </div>
    </div>
    <div class="card flat tint stack tight" style="padding:10px">
      <div class="row between small"><span>品項小計</span><span class="num">${money(Math.round(b.subtotalTotalCents / 100))}</span></div>
      <div class="row between"><b>明細合計</b><b class="num">${money(total)}</b></div>
      ${
        c.enteredAmount > 0 && diff !== 0
          ? html`<div class="stack tight"><span class="small warn-text b">與輸入的總額 ${money(c.enteredAmount)} 相差 ${money(diff, { sign: true })}</span>
              <button type="button" class="btn sm" data-act="ex_adjDiff" data-v="${diff}">把差額當作調整項</button></div>`
          : ''
      }
      ${c.enteredAmount === 0 && total > 0 ? html`<span class="tiny muted">未輸入總額時，以明細合計為準。</span>` : ''}
    </div>
  </div>`;
}

/* ---------------- 動作 ---------------- */

const EX = () => UI.sheet.form;
const exItem = (id) => EX().items.find((i) => i.id === id);
const exAdj = (id) => EX().adjustments.find((a) => a.id === id);

ACT.ex_pad = () => (UI.sheet.padOpen = true);
ACT.ex_key = (d) => {
  const f = EX();
  const k = d.k;
  if (k === 'C') f.expr = '';
  else if (k === '⌫') f.expr = f.expr.slice(0, -1);
  else if (k === '✓') UI.sheet.padOpen = false;
  else if (f.expr.length < 40) f.expr += k === '×' ? '*' : k === '÷' ? '/' : k === '−' ? '-' : k;
};
ACT.ex_quick = (d) => {
  const f = EX();
  f.expr = d.append === '1' ? f.expr + d.v : d.v;
};
ACT.ex_currency = (d) => (EX().currency = d.v);
ACT.ex_ledger = (v) => {
  UI.sheet.form = blankForm(Q.ledger(v), EX().categoryId);
  UI.sheet.fundDecision = null;
};
ACT.ex_title = (v) => {
  EX().title = v;
  return SKIP;
};
ACT.ex_payer = (d) => {
  EX().payMode = 'single';
  EX().payerId = d.id;
  UI.sheet.fundDecision = null;
};
ACT.ex_payMode = (d) => {
  EX().payMode = d.v;
  UI.sheet.fundDecision = null;
};
ACT.ex_multi = (v, el) => (EX().payers[el.dataset.id] = parseNum(v));
ACT.ex_fundSplit = () => {
  const order = Q.ledger(EX().ledgerId).memberIds;
  const me = Q.me(Q.ledger(EX().ledgerId));
  UI.sheet.fundDecision = { payerId: me && order.includes(me) ? me : order[0] };
};
ACT.ex_fundPayer = (v) => (UI.sheet.fundDecision.payerId = v);
ACT.ex_fundCancel = () => (UI.sheet.fundDecision = null);
ACT.ex_splitMode = (d) => (EX().splitMode = d.v);
ACT.ex_equal = (d) => {
  const ids = EX().equalIds;
  EX().equalIds = ids.includes(d.id) ? ids.filter((x) => x !== d.id) : [...ids, d.id];
};
ACT.ex_equalAll = () => (EX().equalIds = [...Q.ledger(EX().ledgerId).memberIds]);
ACT.ex_equalPreset = (d) => {
  const order = Q.ledger(EX().ledgerId).memberIds;
  EX().equalIds = D.presets.find((p) => p.id === d.id).memberIds.filter((id) => order.includes(id));
};
ACT.ex_exact = (v, el) => (EX().exact[el.dataset.id] = parseNum(v));
ACT.ex_exactRest = () => {
  const c = expenseCalc(UI.sheet);
  const f = EX();
  const members = c.order.filter((id) => Q.member(id));
  const remaining = c.amount - members.reduce((t, id) => t + (f.exact[id] || 0), 0);
  const others = members.filter((id) => !f.exact[id]);
  computeShares(remaining, { mode: 'equal', memberIds: others }, c.order).forEach((x) => (f.exact[x.memberId] = x.amount));
};
ACT.ex_weight = (d) => {
  const w = EX().weights;
  w[d.id] = Math.max(0, (w[d.id] || 0) + Number(d.d));
};
ACT.ex_itemAdd = (d) => {
  const ids = Q.ledger(EX().ledgerId).memberIds;
  EX().items.push({ id: uid(), name: '', unitPrice: 0, quantity: 1, memberIds: ids.length === 1 ? [ids[0]] : [] });
};
ACT.ex_itemFromFav = (d) => {
  const fav = D.frequentItems.find((x) => x.id === d.id);
  const ids = Q.ledger(EX().ledgerId).memberIds;
  EX().items.push({ id: uid(), name: fav.name, unitPrice: fav.price, quantity: 1, memberIds: ids.length === 1 ? [ids[0]] : [] });
};
ACT.ex_itemQuery = (v) => (UI.sheet.itemQuery = v);
ACT.ex_itemName = (v, el) => {
  exItem(el.dataset.id).name = v;
  return SKIP;
};
ACT.ex_itemNameDone = () => {};
ACT.ex_itemPrice = (v, el) => (exItem(el.dataset.id).unitPrice = parseNum(v, true));
ACT.ex_itemQty = (v, el) => (exItem(el.dataset.id).quantity = Math.max(0, parseNum(v)));
ACT.ex_itemDel = (d) => (EX().items = EX().items.filter((i) => i.id !== d.id));
ACT.ex_itemMember = (d) => {
  const it = exItem(d.id);
  it.memberIds = it.memberIds.includes(d.m) ? it.memberIds.filter((x) => x !== d.m) : [...it.memberIds, d.m];
};
ACT.ex_itemFav = (d) => {
  const it = exItem(d.id);
  A.upsertFrequentItem({ name: it.name.trim(), price: it.unitPrice, categoryId: EX().categoryId, usageCount: 1 });
  toast(`已把「${it.name.trim()}」加入常用商品`);
};
const ADJ_PRESETS = {
  service: { label: '服務費', type: 'percent', value: 10, distribute: 'proportional' },
  ship: { label: '運費', type: 'fixed', value: 60, distribute: 'equal' },
  discount: { label: '折扣', type: 'fixed', value: -50, distribute: 'proportional' },
  tax: { label: '稅', type: 'percent', value: 5, distribute: 'proportional' },
};
ACT.ex_adjAdd = (d) => EX().adjustments.push({ id: uid(), ...ADJ_PRESETS[d.k] });
ACT.ex_adjDiff = (d) => {
  const v = Number(d.v);
  EX().adjustments.push({ id: uid(), label: v > 0 ? '差額（未列品項）' : '差額（四捨五入／折讓）', type: 'fixed', value: v, distribute: 'proportional' });
};
ACT.ex_adjLabel = (v, el) => {
  exAdj(el.dataset.id).label = v;
  return SKIP;
};
ACT.ex_adjValue = (v, el) => (exAdj(el.dataset.id).value = parseNum(v, true));
ACT.ex_adjType = (v, el) => (exAdj(el.dataset.id).type = v);
ACT.ex_adjDist = (v, el) => (exAdj(el.dataset.id).distribute = v);
ACT.ex_adjDel = (d) => (EX().adjustments = EX().adjustments.filter((a) => a.id !== d.id));
ACT.ex_details = () => (UI.sheet.detailsOpen = !UI.sheet.detailsOpen);
ACT.ex_cat = (d) => (EX().categoryId = d.id);
ACT.ex_date = (v) => (EX().date = v || todayStr());
ACT.ex_note = (v) => {
  EX().note = v;
  return SKIP;
};
ACT.ex_tag = (d) => {
  const t = EX().tags;
  EX().tags = t.includes(d.v) ? t.filter((x) => x !== d.v) : [...t, d.v];
};
ACT.ex_newTag = () => {
  const t = prompt('新增標籤（例如 #代墊）');
  if (!t || !t.trim()) return SKIP;
  const tag = t.trim().startsWith('#') ? t.trim() : `#${t.trim()}`;
  EX().tags = [...new Set([...EX().tags, tag])];
};

function exBaseFields(f) {
  const cat = Q.category(f.categoryId);
  return { ledgerId: f.ledgerId, date: f.date, title: f.title.trim() || (cat ? cat.name : '未命名'), categoryId: f.categoryId, note: f.note.trim() || undefined, tags: f.tags };
}

function exFinish(again, msg, saved) {
  const s = UI.sheet;
  if (s.form.splitMode === 'items') A.bumpFrequentItems(s.form.items.map((i) => i.name));
  const l = saved ? Q.ledger(saved.ledgerId) : null;
  toast(l && (l.memberUids || []).length > 1 ? `${msg}，已同步給群組成員` : msg);
  if (!again) return closeSheet();
  const f = s.form;
  f.expr = '';
  f.title = '';
  f.exact = {};
  f.payers = {};
  if (f.splitMode === 'items') {
    f.items = [];
    f.adjustments = [];
  }
  s.padOpen = true;
  s.fundDecision = null;
  s.savedCount++;
}

ACT.ex_submit = (d) => {
  const s = UI.sheet;
  const c = expenseCalc(s);
  if (c.error) return toast(c.error);
  const f = s.form;
  const editing = s.editingId ? D.expenses.find((e) => e.id === s.editingId) : null;
  const saved = buildExpense(
    {
      ...exBaseFields(f),
      id: editing ? editing.id : undefined,
      createdAt: editing ? editing.createdAt : undefined,
      currency: f.currency,
      originalAmount: f.currency === 'TWD' ? c.amount : c.original,
      amount: c.amount,
      paidBy: c.paidBy,
      split: c.split,
    },
    c.order,
  );
  A.upsertExpense(saved);
  exFinish(d.again === '1', editing ? '已更新帳目' : `已記下 ${money(c.amount)}`, saved);
};

ACT.ex_fundConfirm = () => {
  const s = UI.sheet;
  const c = expenseCalc(s);
  if (c.splitError || !c.fundStats) return toast(c.splitError || '無法拆分');
  const fundPart = Math.max(0, c.fundStats.balance);
  const rest = c.amount - fundPart;
  const portion = splitSharesPortion(computeShares(c.amount, c.split, c.order), fundPart, c.order);
  const base = exBaseFields(s.form);
  const editing = s.editingId ? D.expenses.find((e) => e.id === s.editingId) : null;
  if (fundPart > 0) {
    A.upsertExpense(
      buildExpense(
        { ...base, id: editing ? editing.id : undefined, createdAt: editing ? editing.createdAt : undefined, title: `${base.title}（公基金）`, currency: 'TWD', originalAmount: fundPart, amount: fundPart, paidBy: { kind: 'fund' }, split: { mode: 'exact', amounts: portion.first } },
        c.order,
      ),
    );
  }
  A.upsertExpense(
    buildExpense(
      {
        ...base,
        id: fundPart > 0 || !editing ? undefined : editing.id,
        title: `${base.title}（代墊）`,
        currency: 'TWD',
        originalAmount: rest,
        amount: rest,
        paidBy: { kind: 'members', payers: [{ memberId: s.fundDecision.payerId, amount: rest }] },
        split: { mode: 'exact', amounts: portion.rest },
      },
      c.order,
    ),
  );
  exFinish(false, `已拆成公基金 ${money(fundPart)} ＋ 代墊 ${money(rest)}`);
};

ACT.ex_saveTemplate = () => {
  const s = UI.sheet;
  const c = expenseCalc(s);
  const f = s.form;
  const name = prompt('模板名稱', f.title || '新模板');
  if (!name) return SKIP;
  const cat = Q.category(f.categoryId);
  A.upsertTemplate({
    name,
    emoji: cat ? cat.emoji : '⭐',
    ledgerId: f.ledgerId,
    title: f.title || undefined,
    categoryId: f.categoryId,
    defaultAmount: c.amount || undefined,
    paidBy: f.payMode === 'multi' ? undefined : c.paidBy,
    split: c.split,
  });
  toast(`已存為模板「${name}」`);
};

ACT.ex_delete = () => {
  const removed = A.deleteExpense(UI.sheet.editingId);
  closeSheet();
  if (removed) toast('已刪除帳目', { actionLabel: '復原', onAction: () => A.restoreExpense(removed), ms: 5000 });
};
