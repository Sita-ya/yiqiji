/* =====================================================================
 * 一起記 — 個人記帳：首頁（本月收支、預算、帳戶）、記一筆、帳戶、預算、統計
 * ===================================================================== */
'use strict';

const thisMonth = () => todayStr().slice(0, 7);
const monthTitle = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return y === new Date().getFullYear() ? `${m} 月` : `${y} 年 ${m} 月`;
};
function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1 + n, 1);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
}

function monthTotals(ym) {
  let out = 0;
  let inc = 0;
  for (const t of D.txs) {
    if (!t.date.startsWith(ym)) continue;
    if (t.type === 'out') out += t.amount;
    else if (t.type === 'in') inc += t.amount;
  }
  return { out, inc, net: inc - out };
}

function accountBalances() {
  const bal = new Map(D.accounts.map((a) => [a.id, a.initial || 0]));
  const add = (id, v) => bal.set(id, (bal.get(id) || 0) + v);
  for (const t of D.txs) {
    if (t.type === 'out') add(t.accountId, -t.amount);
    else if (t.type === 'in') add(t.accountId, t.amount);
    else {
      add(t.accountId, -t.amount);
      add(t.toAccountId, t.amount);
    }
  }
  return bal;
}

/** 我在所有群組的淨額 */
function groupSummary() {
  let owe = 0;
  let back = 0;
  let count = 0;
  for (const l of D.ledgers) {
    if (l.archived) continue;
    count++;
    const me = Q.me(l);
    if (!me) continue;
    const m = computeBalances(l, D.expenses, D.settlements).members.find((x) => x.memberId === me);
    if (!m) continue;
    if (m.net < 0) owe += -m.net;
    else back += m.net;
  }
  return { owe, back, count };
}

/** 月份切換列 */
function monthSwitch(act, ym) {
  return html`<div class="month-switch">
    <button class="icon-btn plain" aria-label="上個月" data-act="${act}" data-n="-1">${icon('left', 20)}</button>
    <button class="month-label" data-act="${act}" data-n="0" aria-label="回到這個月">${monthTitle(ym)}</button>
    <button class="icon-btn plain" aria-label="下個月" data-act="${act}" data-n="1" ${ym >= thisMonth() ? 'disabled' : ''}>${icon('right', 20)}</button>
  </div>`;
}

/* =============================== 首頁 =============================== */

function viewHomePage() {
  const ym = UI.homeMonth || (UI.homeMonth = thisMonth());
  const isNow = ym === thisMonth();
  const t = monthTotals(ym);
  const budget = D.settings.budget || 0;
  const list = D.txs.filter((x) => x.date.startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const bal = accountBalances();
  const accounts = Q.accounts();
  const gs = groupSummary();

  let budgetBlock;
  if (budget > 0) {
    const left = budget - t.out;
    const pct = Math.min(100, (t.out / budget) * 100);
    const today = new Date();
    const daysLeft = isNow ? daysInMonth(today.getFullYear(), today.getMonth()) - today.getDate() + 1 : 0;
    budgetBlock = html`<div class="budget-box" data-act="openBudget" role="button" aria-label="調整預算">
      <div class="row between small"><b>🎯 預算 ${money(budget)}</b><b class="${left < 0 ? 'neg' : ''}">${left >= 0 ? `還剩 ${money(left)}` : `超支 ${money(-left)}`}</b></div>
      <div class="meter"><div class="meter-fill ${pct >= 100 ? 'over' : pct >= 80 ? 'warn' : ''}" style="width:${pct}%"></div></div>
      ${isNow && left > 0 ? html`<div class="tiny muted">這個月還有 ${daysLeft} 天，平均每天可以花 <b class="num">${money(Math.floor(left / daysLeft))}</b></div>` : ''}
    </div>`;
  } else {
    budgetBlock = html`<button class="btn sm ghost budget-set" data-act="openBudget">🎯 設定每月預算</button>`;
  }

  return html`
    <div class="page-head">
      <img src="icon.svg" width="36" height="36" alt="" class="mobile-only">
      <h1>記帳</h1>
      ${monthSwitch('homeMonth', ym)}
    </div>

    <div class="card summary-card stack">
      <div class="row between" style="align-items:flex-end">
        <div><div class="tiny muted b">${monthTitle(ym)}支出</div>${moneyEl(t.out, { cls: 'big-number' })}</div>
        <div class="summary-side">
          <div><span class="tiny muted b">收入</span> <span class="num pos b">${money(t.inc)}</span></div>
          <div><span class="tiny muted b">結餘</span> <span class="num b ${t.net < 0 ? 'neg' : ''}">${money(t.net)}</span></div>
        </div>
      </div>
      ${budgetBlock}
    </div>

    <div class="hscroll accounts-strip">
      ${accounts.map((a) => {
        const v = bal.get(a.id) || 0;
        return html`<button class="account-chip" data-act="openAccount" data-id="${a.id}"><span class="e">${a.emoji}</span>
          <span class="tiny b ellipsis">${a.name}</span><span class="num small ${v < 0 ? 'neg' : ''}">${money(v)}</span></button>`;
      })}
      <button class="account-chip add" data-act="openAccount" aria-label="新增帳戶"><span class="e">＋</span><span class="tiny b">帳戶</span></button>
    </div>

    ${
      gs.count
        ? html`<div class="card clickable row group-mini" data-act="go" data-route="ledgers">
            ${icon('users', 24)}
            <div class="grow"><div class="b">群組分帳</div>
              <div class="small muted">${gs.owe || gs.back ? html`${gs.owe ? html`還要付 <b class="num neg">${money(gs.owe)}</b>` : ''}${gs.owe && gs.back ? ' · ' : ''}${gs.back ? html`可拿回 <b class="num pos">${money(gs.back)}</b>` : ''}` : `${gs.count} 個群組，目前都結清了 ✓`}</div></div>
            ${icon('right', 20)}
          </div>`
        : ''
    }

    ${
      list.length === 0
        ? emptyState(isNow ? '這個月還沒有紀錄，按右下角的 ＋ 記下第一筆吧！' : '這個月沒有紀錄', '', 'notebook')
        : groupByDate(list).map((g) => {
            const out = g.items.filter((x) => x.type === 'out').reduce((s, x) => s + x.amount, 0);
            const inc = g.items.filter((x) => x.type === 'in').reduce((s, x) => s + x.amount, 0);
            return html`<div class="date-group">
              <div class="row between"><span class="date-label">${dateLabel(g.date)}</span>
                <span class="small muted num" style="white-space:nowrap">${out ? `−${money(out)}` : ''}${out && inc ? '　' : ''}${inc ? html`<span class="pos">+${money(inc)}</span>` : ''}</span></div>
              <div class="card" style="padding:6px">${g.items.map(txRow)}</div>
            </div>`;
          })
    }`;
}

ACT.homeMonth = (d) => {
  UI.homeMonth = Number(d.n) === 0 ? thisMonth() : shiftMonth(UI.homeMonth, Number(d.n));
  if (UI.homeMonth > thisMonth()) UI.homeMonth = thisMonth();
};

function txRow(t) {
  const c = Q.category(t.categoryId);
  const a = Q.account(t.accountId);
  const to = Q.account(t.toAccountId);
  const accName = (x) => (x ? `${x.emoji} ${x.name}` : '帳戶已刪除');
  const move = t.type === 'move';
  const title = move ? '轉帳' : t.title || (c ? c.name : '未分類');
  const sub = move ? `${accName(a)} → ${accName(to)}` : `${t.title && c ? c.name + ' · ' : ''}${accName(a)}`;
  const content = html`<div class="list-item" style="cursor:pointer;padding:10px 8px" data-act="tx_edit" data-id="${t.id}">
    <span class="emoji-badge" style="background:${move ? 'var(--primary-light)' : c ? c.color : 'var(--tea)'}">${move ? '🔁' : c ? c.emoji : '📌'}</span>
    <div class="grow" style="min-width:0"><div class="ellipsis b">${title}</div><div class="small muted ellipsis">${sub}</div></div>
    <div class="num b ${t.type === 'in' ? 'pos' : ''}">${t.type === 'in' ? '+' : t.type === 'out' ? '−' : ''}${money(t.amount)}</div>
  </div>`;
  return swipeRow(t.id, content, [
    { label: '編輯', icon: 'pencil', color: 'var(--primary)', act: 'tx_edit', id: t.id },
    { label: '刪除', icon: 'trash', color: 'var(--rose)', act: 'tx_del', id: t.id },
  ]);
}

ACT.tx_edit = (d) => {
  UI.swipeOpen = null;
  openTx({ id: d.id });
};
ACT.tx_del = (d) => {
  UI.swipeOpen = null;
  const t = A.deleteTx(d.id);
  if (t) toast('已刪除一筆紀錄', { actionLabel: '復原', onAction: () => A.restoreTx(t), ms: 5000 });
};

/* =============================== 記一筆 =============================== */

/** 最常用的分類（看最近 60 筆） */
function usualCategory(type) {
  const kind = type === 'in' ? 'income' : 'expense';
  const cats = Q.categories(kind);
  const count = new Map();
  D.txs
    .filter((t) => t.type === type)
    .slice(-60)
    .forEach((t) => count.set(t.categoryId, (count.get(t.categoryId) || 0) + 1));
  const best = [...count.entries()].sort((a, b) => b[1] - a[1]).find(([id]) => cats.some((c) => c.id === id));
  return best ? best[0] : cats[0] ? cats[0].id : '';
}

function openTx(req) {
  req = req || {};
  const t = req.id ? D.txs.find((x) => x.id === req.id) : null;
  const accounts = Q.accounts();
  const lastAcc = Q.account(D.settings.lastAccountId) && !Q.account(D.settings.lastAccountId).archived ? D.settings.lastAccountId : accounts[0] ? accounts[0].id : '';
  const type = t ? t.type : req.type || 'out';
  const ym = UI.homeMonth || thisMonth();
  const form = t
    ? { type, expr: String(t.amount), categoryId: t.categoryId || '', accountId: t.accountId, toAccountId: t.toAccountId || '', title: t.title || '', date: t.date }
    : {
        type,
        expr: '',
        categoryId: type === 'move' ? '' : usualCategory(type),
        accountId: lastAcc,
        toAccountId: (accounts.find((a) => a.id !== lastAcc) || {}).id || '',
        title: '',
        date: ym === thisMonth() ? todayStr() : `${ym}-01`,
      };
  openSheet({ type: 'tx', editingId: t ? t.id : null, form, padOpen: !t, savedCount: 0 });
}

SHEETS.tx = () => {
  const s = UI.sheet;
  const f = s.form;
  const editing = !!s.editingId;
  const amount = Math.round(evaluateLoose(f.expr) || 0);
  const kind = f.type === 'in' ? 'income' : 'expense';
  const cats = Q.categories(kind);
  const accounts = Q.accounts();
  const endsWithOp = f.expr === '' || /[+\-*/(]$/.test(f.expr);
  const yesterday = addDays(todayStr(), -1);
  const accChips = (act, cur) =>
    html`<div class="chips">${accounts.map((a) => html`<button type="button" class="chip text ${cur === a.id ? 'on' : ''}" data-act="${act}" data-id="${a.id}">${a.emoji} ${a.name}</button>`)}</div>`;

  const body = html`<div class="stack loose">
    ${segment('tx_type', f.type, [
      { value: 'out', label: '支出' },
      { value: 'in', label: '收入' },
      { value: 'move', label: '轉帳' },
    ])}
    ${
      f.type !== 'move'
        ? html`<div class="cat-grid" role="group" aria-label="分類">${cats.map(
            (c) => html`<button type="button" class="cat-btn ${f.categoryId === c.id ? 'on' : ''}" data-act="tx_cat" data-id="${c.id}" aria-pressed="${f.categoryId === c.id}">
              <span class="e" style="background:${c.color}">${c.emoji}</span><span class="n">${c.name}</span></button>`,
          )}<button type="button" class="cat-btn" data-act="openCategory" data-kind="${kind}" aria-label="新增分類"><span class="e add">＋</span><span class="n">新增</span></button></div>`
        : ''
    }
    <div class="stack tight">
      <div class="amount-display ${s.padOpen ? 'focus' : ''} ${f.type === 'in' ? 'income' : ''}" data-act="ex_pad" role="button" aria-label="輸入金額">
        <div class="expr">${isExpression(f.expr) ? prettyExpr(f.expr) : f.type === 'in' ? '收入金額' : f.type === 'move' ? '轉帳金額' : '支出金額'}</div>
        <div class="value num">${money(amount)}</div>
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
    </div>
    ${
      f.type === 'move'
        ? html`<div class="field"><span>從哪個帳戶</span>${accChips('tx_acc', f.accountId)}</div>
            <div class="field"><span>轉到哪個帳戶</span>${accChips('tx_to', f.toAccountId)}</div>`
        : html`<div class="field"><span>${f.type === 'in' ? '存進哪個帳戶' : '用哪個帳戶付'}</span>${accChips('tx_acc', f.accountId)}</div>`
    }
    <input class="input" data-fid="tx-title" data-input="tx_title" maxlength="40" value="${f.title}" placeholder="${f.type === 'move' ? '備註（選填，例如：繳卡費）' : '名稱（選填，例如：午餐、捷運）'}">
    <div class="row wrap">
      <button type="button" class="chip text ${f.date === todayStr() ? 'on' : ''}" data-act="tx_day" data-v="${todayStr()}">今天</button>
      <button type="button" class="chip text ${f.date === yesterday ? 'on' : ''}" data-act="tx_day" data-v="${yesterday}">昨天</button>
      <input class="input sm" type="date" style="width:auto;flex:1;min-width:140px" data-change="tx_date" value="${f.date}" aria-label="日期">
    </div>
    ${editing ? html`<button class="btn sm rose" style="align-self:flex-start" data-act="tx_delete">${icon('trash', 16)} 刪除這筆</button>` : ''}
  </div>`;

  const footer = html`<div class="row">
    ${editing ? '' : html`<button class="btn" data-act="tx_submit" data-again="1" ${amount > 0 ? '' : 'disabled'}>再記一筆</button>`}
    <button class="btn primary grow lg" data-act="tx_submit" ${amount > 0 ? '' : 'disabled'}>${editing ? '儲存' : '記下來'}</button>
  </div>`;
  const title = editing ? '編輯紀錄' : s.savedCount ? `再記一筆（已記 ${s.savedCount} 筆）` : '記一筆';
  return viewSheet({ title, body, footer, key: 'tx' });
};

const TX = () => UI.sheet.form;
ACT.tx_type = (d) => {
  const f = TX();
  if (f.type === d.v) return;
  f.type = d.v;
  f.categoryId = d.v === 'move' ? '' : usualCategory(d.v);
  if (d.v === 'move' && (!f.toAccountId || f.toAccountId === f.accountId)) f.toAccountId = (Q.accounts().find((a) => a.id !== f.accountId) || {}).id || '';
};
ACT.tx_cat = (d) => (TX().categoryId = d.id);
ACT.tx_acc = (d) => (TX().accountId = d.id);
ACT.tx_to = (d) => (TX().toAccountId = d.id);
ACT.tx_title = (v) => {
  TX().title = v;
  return SKIP;
};
ACT.tx_day = (d) => (TX().date = d.v);
ACT.tx_date = (v) => (TX().date = v || todayStr());
ACT.tx_delete = () => {
  const t = A.deleteTx(UI.sheet.editingId);
  closeSheet();
  if (t) toast('已刪除一筆紀錄', { actionLabel: '復原', onAction: () => A.restoreTx(t), ms: 5000 });
};
ACT.tx_submit = (d) => {
  const s = UI.sheet;
  const f = s.form;
  const amount = Math.round(evaluateLoose(f.expr) || 0);
  if (amount <= 0) return toast('請輸入金額');
  if (!f.accountId || !Q.account(f.accountId)) return toast('請選擇帳戶');
  if (f.type === 'move' && (!f.toAccountId || f.toAccountId === f.accountId)) return toast('請選擇另一個要轉入的帳戶');
  if (f.type !== 'move' && !f.categoryId) return toast('請選擇分類');
  const old = s.editingId ? D.txs.find((x) => x.id === s.editingId) : null;
  A.upsertTx({
    id: old ? old.id : undefined,
    createdAt: old ? old.createdAt : undefined,
    type: f.type,
    amount,
    accountId: f.accountId,
    toAccountId: f.type === 'move' ? f.toAccountId : undefined,
    categoryId: f.type === 'move' ? undefined : f.categoryId,
    title: f.title.trim() || undefined,
    date: f.date,
  });
  if (D.settings.lastAccountId !== f.accountId) A.updateSettings({ lastAccountId: f.accountId });

  // 存好後的提示：超過預算時提醒
  let msg = old ? '已更新' : `已記下${f.type === 'in' ? '收入' : f.type === 'move' ? '轉帳' : ''} ${money(amount)}`;
  const budget = D.settings.budget || 0;
  if (f.type === 'out' && budget > 0) {
    const out = monthTotals(f.date.slice(0, 7)).out;
    if (out > budget) msg += `　⚠️ ${monthTitle(f.date.slice(0, 7))}已超支 ${money(out - budget)}`;
    else if (out >= budget * 0.8) msg += `　預算只剩 ${money(budget - out)}`;
  }
  toast(msg, { ms: 3500 });
  if (d.again !== '1') return closeSheet();
  f.expr = '';
  f.title = '';
  s.padOpen = true;
  s.savedCount++;
};

/* =============================== 帳戶 =============================== */

ACT.openAccount = (d) => {
  const a = d && d.id ? Q.account(d.id) : null;
  openSheet({ type: 'account', id: a ? a.id : null, draft: a ? { ...a } : { name: '', emoji: '👛', initial: 0 } });
};
SHEETS.account = () => {
  const s = UI.sheet;
  const a = s.draft;
  const bal = s.id ? accountBalances().get(s.id) || 0 : null;
  const used = s.id && D.txs.some((t) => t.accountId === s.id || t.toAccountId === s.id);
  const count = s.id ? D.txs.filter((t) => t.accountId === s.id || t.toAccountId === s.id).length : 0;
  return viewSheet({
    title: s.id ? '編輯帳戶' : '新增帳戶',
    body: html`<div class="stack loose">
      ${s.id ? html`<div class="card flat tint row between"><span class="b">目前餘額</span>${moneyEl(bal, { cls: 'title-font', tone: bal < 0 ? 'neg' : '' })}</div>` : ''}
      <label class="field"><span>名稱</span><input class="input" data-fid="ac-name" data-input="ac_name" maxlength="16" value="${a.name}" placeholder="例如：中信帳戶、悠遊卡"></label>
      <div class="field"><span>圖示</span><div class="chips">${ACCOUNT_EMOJIS.map(
        (e) => html`<button type="button" class="chip text ${a.emoji === e ? 'on' : ''}" style="font-size:1.2rem" data-act="ac_emoji" data-v="${e}">${e}</button>`,
      )}</div></div>
      <label class="field"><span>一開始的餘額（信用卡欠款請填負數，例如 -3000）</span>
        <input class="input num-input" type="text" inputmode="numeric" data-fid="ac-initial" data-input="ac_initial" value="${a.initial || ''}" placeholder="0"></label>
      ${s.id ? html`<p class="tiny muted">這個帳戶有 ${count} 筆紀錄。目前餘額＝一開始的餘額＋收入－支出±轉帳。</p>` : ''}
      ${s.id ? html`<button class="btn sm rose" style="align-self:flex-start" data-act="ac_delete">${icon(used ? 'archive' : 'trash', 16)} ${used ? '封存帳戶' : '刪除帳戶'}</button>` : ''}
    </div>`,
    footer: html`<button class="btn primary block lg" data-act="ac_save">儲存</button>`,
  });
};
ACT.ac_name = (v) => {
  UI.sheet.draft.name = v;
  return SKIP;
};
ACT.ac_emoji = (d) => (UI.sheet.draft.emoji = d.v);
ACT.ac_initial = (v) => {
  const n = parseInt(String(v).replace(/[^\d-]/g, ''), 10);
  UI.sheet.draft.initial = Number.isNaN(n) ? 0 : n;
  return SKIP;
};
ACT.ac_save = () => {
  const a = UI.sheet.draft;
  if (!a.name.trim()) return toast('請輸入帳戶名稱');
  A.upsertAccount({ id: UI.sheet.id || undefined, name: a.name.trim(), emoji: a.emoji, initial: a.initial || 0 });
  closeSheet();
};
ACT.ac_delete = () => {
  if (Q.accounts().length <= 1) return toast('至少要保留一個帳戶');
  const r = A.deleteAccount(UI.sheet.id);
  closeSheet();
  toast(r === 'archived' ? '已封存帳戶（以前的紀錄會保留）' : '已刪除帳戶');
};

/* =============================== 預算 =============================== */

ACT.openBudget = () => openSheet({ type: 'budget', budget: D.settings.budget || 0, cat: { ...(D.settings.catBudgets || {}) }, showCats: Object.keys(D.settings.catBudgets || {}).length > 0 });
SHEETS.budget = () => {
  const s = UI.sheet;
  const ym = thisMonth();
  const spent = new Map();
  D.txs.filter((t) => t.type === 'out' && t.date.startsWith(ym)).forEach((t) => spent.set(t.categoryId, (spent.get(t.categoryId) || 0) + t.amount));
  const cats = Q.categories('expense');
  const catSum = Object.values(s.cat).reduce((a, b) => a + (b || 0), 0);
  return viewSheet({
    title: '每月預算',
    body: html`<div class="stack loose">
      <label class="field"><span>每個月最多花多少？（填 0 代表不設定）</span>
        ${numInput({ fid: 'bg-total', act: 'bg_total', value: s.budget, cls: 'lg-input', placeholder: '例如 20000' })}</label>
      <p class="small muted">首頁會顯示還剩多少、每天平均可以花多少；快超過時記帳會提醒你。</p>
      <div class="card flat stack">
        ${switchEl('bg_showCats', s.showCats, '也幫各分類設定預算')}
        ${
          s.showCats
            ? html`<div class="stack tight expand">${cats.map(
                (c) => html`<div class="row"><span class="emoji-badge" style="background:${c.color};width:32px;height:32px;font-size:1rem">${c.emoji}</span>
                  <span class="grow b small">${c.name}<br><span class="tiny muted">本月已花 ${money(spent.get(c.id) || 0)}</span></span>
                  ${numInput({ fid: 'bg-c-' + c.id, act: 'bg_cat', value: s.cat[c.id], cls: 'sm', style: 'width:110px', extra: `data-id="${c.id}"` })}</div>`,
              )}
              ${s.budget > 0 && catSum > s.budget ? html`<div class="small warn-text b">分類預算加起來（${money(catSum)}）超過總預算了</div>` : ''}</div>`
            : ''
        }
      </div>
    </div>`,
    footer: html`<button class="btn primary block lg" data-act="bg_save">儲存</button>`,
  });
};
ACT.bg_total = (v) => {
  UI.sheet.budget = parseNum(v);
  return SKIP;
};
ACT.bg_showCats = (v) => (UI.sheet.showCats = v);
ACT.bg_cat = (v, el) => {
  UI.sheet.cat[el.dataset.id] = parseNum(v);
  return SKIP;
};
ACT.bg_save = () => {
  const s = UI.sheet;
  const cat = s.showCats ? Object.fromEntries(Object.entries(s.cat).filter(([, v]) => v > 0)) : {};
  A.updateSettings({ budget: Math.max(0, s.budget || 0), catBudgets: cat });
  closeSheet();
  toast(s.budget > 0 ? `已設定每月預算 ${money(s.budget)}` : '已取消每月預算');
};

/* =============================== 統計 =============================== */

function viewStatsPage() {
  const ym = UI.statsMonth || (UI.statsMonth = thisMonth());
  const kind = UI.statsKind || 'out';
  const t = monthTotals(ym);
  const list = D.txs.filter((x) => x.date.startsWith(ym) && x.type === kind);
  const [y, m] = ym.split('-').map(Number);
  const days = [];
  const n = daysInMonth(y, m - 1);
  for (let i = 1; i <= n; i++) {
    const ds = `${ym}-${pad2(i)}`;
    days.push({ label: `${i}`, amount: list.filter((x) => x.date === ds).reduce((s, x) => s + x.amount, 0) });
  }
  const catBudgets = D.settings.catBudgets || {};
  const spentBy = new Map();
  if (kind === 'out') list.forEach((x) => spentBy.set(x.categoryId, (spentBy.get(x.categoryId) || 0) + x.amount));
  const budgetRows = Object.entries(catBudgets)
    .map(([id, b]) => ({ c: Q.category(id), b, spent: spentBy.get(id) || 0 }))
    .filter((r) => r.c);

  // 我在各群組這個月的分攤
  const shareOf = (e) => {
    const l = Q.ledger(e.ledgerId);
    const me = l ? Q.me(l) : null;
    return me ? (e.shares.find((s) => s.memberId === me) || {}).amount || 0 : 0;
  };
  const groupRows = D.ledgers
    .map((l) => ({ l, amount: D.expenses.filter((e) => e.ledgerId === l.id && e.date.startsWith(ym)).reduce((s, e) => s + shareOf(e), 0) }))
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return html`
    <div class="page-head"><h1>統計</h1>${monthSwitch('statsMonth', ym)}</div>
    <div class="stack loose">
      <div class="card summary-card row between">
        <div><div class="tiny muted b">支出</div>${moneyEl(t.out, { cls: 'title-font' })}</div>
        <div><div class="tiny muted b">收入</div><span class="num pos title-font">${money(t.inc)}</span></div>
        <div><div class="tiny muted b">結餘</div><span class="num title-font ${t.net < 0 ? 'neg' : ''}">${money(t.net)}</span></div>
      </div>
      ${segment('statsKind', kind, [
        { value: 'out', label: '支出分析' },
        { value: 'in', label: '收入分析' },
      ])}
      ${
        list.length === 0
          ? emptyState(`${monthTitle(ym)}沒有${kind === 'in' ? '收入' : '支出'}紀錄`, '', 'notebook')
          : html`<div class="card"><h3 class="mb">依分類</h3>${donutChart(categoryData(list, (x) => x.amount))}</div>
            <div class="card"><h3 class="mb">每日${kind === 'in' ? '收入' : '支出'}</h3>${dailyBarChart(days)}</div>`
      }
      ${
        kind === 'out' && budgetRows.length
          ? html`<div class="card stack"><h3>分類預算</h3>${budgetRows.map((r) => {
              const pct = Math.min(100, (r.spent / r.b) * 100);
              return html`<div class="stack tight"><div class="row between small"><b>${r.c.emoji} ${r.c.name}</b><span class="num ${r.spent > r.b ? 'neg b' : ''}">${money(r.spent)} / ${money(r.b)}</span></div>
                <div class="meter"><div class="meter-fill ${pct >= 100 ? 'over' : pct >= 80 ? 'warn' : ''}" style="width:${pct}%"></div></div></div>`;
            })}</div>`
          : ''
      }
      ${
        groupRows.length
          ? html`<div class="card"><h3 class="mb">群組分攤（我負擔的部分）</h3>
              <p class="tiny muted mb">群組帳目是大家一起記的，這裡只算你應該負擔的金額，不會重複算進上面的個人支出。</p>
              <div class="list">${groupRows.map(
                (x) => html`<div class="list-item" style="cursor:pointer" data-act="go" data-route="ledger" data-id="${x.l.id}" data-tab="stats">
                  <span>${x.l.type === 'trip' ? '✈️' : '🏠'}</span><span class="grow b">${x.l.name}</span><span class="num">${money(x.amount)}</span></div>`,
              )}</div></div>`
          : ''
      }
    </div>`;
}
ACT.statsMonth = (d) => {
  UI.statsMonth = Number(d.n) === 0 ? thisMonth() : shiftMonth(UI.statsMonth, Number(d.n));
  if (UI.statsMonth > thisMonth()) UI.statsMonth = thisMonth();
};
ACT.statsKind = (d) => (UI.statsKind = d.v);
