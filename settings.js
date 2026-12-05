/* =====================================================================
 * 一起記 — 設定：我是誰、常用功能、分類、週期性帳目、標籤、備份
 * ===================================================================== */
'use strict';

function section(title, desc, action, body) {
  return html`<section class="mt">
    <div class="section-title"><h3>${title}</h3>${action || ''}</div>
    ${desc ? html`<p class="small muted mb">${desc}</p>` : ''}${body}
  </section>`;
}

function moveButtons(act, id) {
  return html`<button class="icon-btn plain" aria-label="上移" data-act="${act}" data-id="${id}" data-dir="-1">${icon('arrowUp', 18)}</button>
    <button class="icon-btn plain" aria-label="下移" data-act="${act}" data-id="${id}" data-dir="1">${icon('arrowDown', 18)}</button>`;
}

function viewSettingsPage() {
  const user = CLOUD.user || {};
  const meMember = Q.member(Q.me());
  const templates = Q.templates();
  const items = [...D.frequentItems].sort((a, b) => b.usageCount - a.usageCount);
  const removable = (act, v, label) => html`<span class="chip text">${label}<button class="icon-btn plain" style="width:22px;height:22px" aria-label="移除 ${label}" data-act="${act}" data-v="${v}">${icon('x', 14)}</button></span>`;
  const bal = accountBalances();
  const catList = (kind) =>
    html`<div class="card list" style="padding:4px 10px">${Q.categories(kind).map(
      (c) => html`<div class="list-item" style="gap:6px"><span class="emoji-badge" style="background:${c.color};width:36px;height:36px">${c.emoji}</span>
        <span class="grow b">${c.name}</span>${moveButtons('st_moveCategory', c.id)}
        <button class="icon-btn" aria-label="編輯 ${c.name}" data-act="openCategory" data-id="${c.id}">${icon('pencil', 18)}</button></div>`,
    )}</div>`;

  return html`
    <div class="page-head"><h1>設定</h1></div>
    <div class="card row account-card">
      ${user.photo ? html`<img class="avatar" src="${user.photo}" width="48" height="48" alt="" referrerpolicy="no-referrer">` : avatar(meMember, 48)}
      <div class="grow" style="min-width:0">
        <div class="b ellipsis">${meMember ? meMember.name : user.name}</div>
        <div class="tiny muted ellipsis">${user.email || ''}</div>
        <div class="tiny ${CLOUD.online ? 'pos' : 'warn-text'} b" style="display:flex;align-items:center;gap:4px">${icon('cloud', 14)}${CLOUD.online ? '已登入，資料自動同步' : '離線中，連上網路後自動同步'}${cloudMode() === 'mock' ? '（測試模式）' : ''}</div>
      </div>
      <button class="btn sm" data-act="mp_edit" data-id="${Q.me()}">${icon('pencil', 16)} 改名</button>
    </div>

    ${section(
      '🌗 外觀',
      '「跟隨系統」會依手機的淺色／深色設定自動切換。這個設定只存在這台裝置。',
      '',
      html`<div class="segment theme-seg" role="radiogroup" aria-label="外觀">
        ${[
          ['auto', '📱 跟隨系統'],
          ['light', '☀️ 淺色'],
          ['dark', '🌙 深色'],
        ].map(([v, label]) => html`<button class="${themePref() === v ? 'on' : ''}" role="radio" aria-checked="${themePref() === v ? 'true' : 'false'}" data-act="setTheme" data-v="${v}">${label}</button>`)}
      </div>`,
    )}

    ${section(
      '💳 我的帳戶',
      '現金、銀行、信用卡分開記，各自看餘額。',
      html`<button class="btn sm" data-act="openAccount">${icon('plus', 16)} 新增</button>`,
      html`<div class="card list" style="padding:4px 10px">${Q.accounts().map((a) => {
        const v = bal.get(a.id) || 0;
        return html`<div class="list-item clickable" data-act="openAccount" data-id="${a.id}"><span style="font-size:1.4rem">${a.emoji}</span>
          <span class="grow b">${a.name}</span><span class="num ${v < 0 ? 'neg' : ''}">${money(v)}</span>${icon('right', 18)}</div>`;
      })}</div>`,
    )}

    ${section(
      '🎯 每月預算',
      D.settings.budget ? `目前每月 ${money(D.settings.budget)}${Object.keys(D.settings.catBudgets || {}).length ? `，另有 ${Object.keys(D.settings.catBudgets).length} 個分類預算` : ''}。` : '還沒設定。設定後首頁會顯示還剩多少、每天可以花多少。',
      html`<button class="btn sm" data-act="openBudget">${icon('pencil', 16)} ${D.settings.budget ? '調整' : '設定'}</button>`,
      '',
    )}

    ${section('📤 支出分類', '', html`<button class="btn sm" data-act="openCategory" data-kind="expense">${icon('plus', 16)} 新增</button>`, catList('expense'))}
    ${section('📥 收入分類', '', html`<button class="btn sm" data-act="openCategory" data-kind="income">${icon('plus', 16)} 新增</button>`, catList('income'))}

    <h2 style="margin-top:28px">群組記帳常用功能</h2>

    ${section(
      '⚡ 快捷記帳模板',
      '模板會以大按鈕出現在帳本上方，點一下就開啟已填好的記帳表單。也可以在任何一筆帳目的編輯畫面按「存為模板」。',
      html`<button class="btn sm" data-act="openTemplate">${icon('plus', 16)} 新增</button>`,
      templates.length
        ? html`<div class="card list" style="padding:4px 10px">${templates.map((t) => {
            const l = t.ledgerId ? Q.ledger(t.ledgerId) : null;
            return html`<div class="list-item" style="gap:6px"><span style="font-size:1.4rem">${t.emoji}</span>
              <div class="grow"><div class="b">${t.name}</div><div class="tiny muted">${t.ledgerId ? (l ? l.name : '帳本已刪除') : '不綁帳本'}${t.defaultAmount ? ' · ' + money(t.defaultAmount) : ''}${D.recurring.some((r) => r.templateId === t.id && r.active) ? ' · 🔁 週期' : ''}</div></div>
              ${moveButtons('st_moveTemplate', t.id)}
              <button class="icon-btn" aria-label="編輯 ${t.name}" data-act="openTemplate" data-id="${t.id}">${icon('pencil', 18)}</button></div>`;
          })}</div>`
        : '',
    )}

    ${section(
      '🛒 常用商品',
      '逐項明細時可以搜尋點選；依使用次數自動排序。輸入新品項時也會詢問是否加入。',
      html`<button class="btn sm" data-act="openItem">${icon('plus', 16)} 新增</button>`,
      items.length
        ? html`<div class="card list" style="padding:4px 10px">${items.map(
            (x) => html`<div class="list-item"><span class="grow b">${x.name}</span><span class="tiny muted">用過 ${x.usageCount} 次</span><span class="num">${money(x.price)}</span>
              <button class="icon-btn" aria-label="編輯 ${x.name}" data-act="openItem" data-id="${x.id}">${icon('pencil', 18)}</button></div>`,
          )}</div>`
        : '',
    )}

    ${section(
      '💰 常用金額按鈕',
      '顯示在數字鍵盤上方，一點就帶入。',
      '',
      html`<div class="card stack">
        <div class="chips">${D.settings.quickAmounts.map((a) => removable('st_delAmount', a, a.toLocaleString('en-US')))}</div>
        <div class="row">${numInput({ fid: 'st-amount', act: 'st_amountInput', value: UI.newAmount, cls: 'sm grow', placeholder: '例如 200', extra: 'data-enter="st_addAmount"' })}
          <button class="btn sm" data-act="st_addAmount">${icon('plus', 16)} 加入</button></div>
      </div>`,
    )}

    ${section('👥 常用成員組合', `目前有 ${D.presets.length} 組。`, '', html`<button class="btn sm" data-act="go" data-route="members">到成員頁管理</button>`)}

    ${section(
      '🔁 週期性帳目',
      '從模板設定每週或每月自動產生一筆帳目（例如房租、Netflix 分攤）。模板需綁定帳本並設定預設金額。開啟網頁時會自動補上到期的帳目。',
      html`<button class="btn sm" data-act="openRule" ${templates.length ? '' : 'disabled'}>${icon('plus', 16)} 新增</button>`,
      html`${templates.length ? '' : html`<p class="small muted">請先建立一個快捷記帳模板。</p>`}
        ${
          D.recurring.length
            ? html`<div class="card list" style="padding:4px 10px">${D.recurring.map((r) => {
                const t = D.templates.find((x) => x.id === r.templateId);
                return html`<div class="list-item" style="${r.active ? '' : 'opacity:.55'}"><span style="font-size:1.3rem">${t ? t.emoji : '❔'}</span>
                  <div class="grow"><div class="b">${t ? t.name : '模板已刪除'}</div>
                    <div class="tiny muted">${r.frequency === 'monthly' ? `每月 ${r.dayOfPeriod} 日` : `每週${WEEK[r.dayOfPeriod]}`} · 下次 ${r.nextDate}${r.active ? '' : ' · 已暫停'}</div></div>
                  <button class="icon-btn" aria-label="編輯" data-act="openRule" data-id="${r.id}">${icon('pencil', 18)}</button></div>`;
              })}</div>`
            : ''
        }`,
    )}

    ${section(
      '#️⃣ 常用標籤',
      '記帳時可以快速點選。',
      '',
      html`<div class="card stack">
        <div class="chips">${D.settings.tags.map((t) => removable('st_delTag', t, t))}</div>
        <div class="row"><input class="input sm grow" data-fid="st-tag" data-input="st_tagInput" data-enter="st_addTag" value="${UI.newTag || ''}" placeholder="例如 #公司">
          <button class="btn sm" data-act="st_addTag">${icon('plus', 16)} 加入</button></div>
      </div>`,
    )}

    <h2 style="margin-top:32px">資料備份</h2>
    <div class="card stack mt">
      <div class="notice info small">資料已存在雲端，換手機登入同一個 Google 帳號就會回來。也可以另外匯出一份備份檔自己保存。</div>
      ${D.settings.lastExportAt ? html`<p class="tiny muted">上次匯出：${localTime(D.settings.lastExportAt, false)}</p>` : ''}
      <div class="row wrap">
        <button class="btn primary" data-act="st_export">${icon('download', 20)} 匯出備份</button>
        <button class="btn" data-act="st_pickImport">${icon('upload', 20)} 匯入備份</button>
        <input id="import-file" type="file" accept="application/json,.json" hidden data-change="st_import">
      </div>
      ${
        D.ledgers.length
          ? html`<div class="row"><select class="input sm grow" data-change="st_csvLedger" aria-label="要匯出 CSV 的帳本"><option value="">選擇要匯出 CSV 的帳本</option>${D.ledgers.map((l) => html`<option value="${l.id}" ${l.id === UI.csvLedger ? 'selected' : ''}>${l.name}</option>`)}</select>
              <button class="btn sm" data-act="st_csv" ${UI.csvLedger ? '' : 'disabled'}>${icon('file', 16)} 匯出 CSV</button></div>`
          : ''
      }
    </div>
    <div class="row wrap" style="margin-top:28px;justify-content:center">
      <button class="btn sm" data-act="replayTips">${icon('repeat', 16)} 重新播放新手引導</button>
      <button class="btn sm rose" data-act="signOut">${icon('logout', 16)} 登出</button>
    </div>
    <p class="tiny muted center" style="margin-top:16px">一起記 v2.0 · Google 登入 · 雲端即時同步 · <a href="test.html" target="_blank" rel="noopener">驗收測試</a></p>`;
}

ACT.st_me = (v) => A.updateSettings({ meId: v || undefined });
ACT.st_moveTemplate = (d) => A.moveTemplate(d.id, Number(d.dir));
ACT.st_moveCategory = (d) => A.moveCategory(d.id, Number(d.dir));
ACT.st_amountInput = (v) => {
  UI.newAmount = parseNum(v);
  return SKIP;
};
ACT.st_addAmount = () => {
  if (!(UI.newAmount > 0)) return SKIP;
  A.updateSettings({ quickAmounts: [...new Set([...D.settings.quickAmounts, UI.newAmount])].sort((a, b) => a - b) });
  UI.newAmount = 0;
};
ACT.st_delAmount = (d) => A.updateSettings({ quickAmounts: D.settings.quickAmounts.filter((x) => x !== Number(d.v)) });
ACT.st_tagInput = (v) => {
  UI.newTag = v;
  return SKIP;
};
ACT.st_addTag = () => {
  const r = (UI.newTag || '').trim();
  if (!r) return SKIP;
  A.updateSettings({ tags: [...new Set([...D.settings.tags, r.startsWith('#') ? r : '#' + r])] });
  UI.newTag = '';
};
ACT.st_delTag = (d) => A.updateSettings({ tags: D.settings.tags.filter((x) => x !== d.v) });
ACT.st_export = () => {
  downloadText(`一起記備份-${todayStr()}.json`, backupJson());
  A.updateSettings({ lastExportAt: nowISO(), lastBackupReminderAt: nowISO() });
  toast('已匯出備份檔');
};
ACT.st_pickImport = () => {
  document.getElementById('import-file').click();
  return SKIP;
};
ACT.st_import = (files) => {
  const file = files && files[0];
  if (!file) return SKIP;
  file.text().then((text) => {
    try {
      const parsed = parseBackup(text);
      openSheet({ type: 'import', ...parsed });
    } catch (e) {
      toast(e.message || '匯入失敗');
    }
    render();
  });
  return SKIP;
};
ACT.st_csvLedger = (v) => (UI.csvLedger = v);
ACT.st_csv = () => {
  const l = Q.ledger(UI.csvLedger);
  if (l) downloadText(`${l.name}.csv`, ledgerCsv(l, D.expenses, D.members, D.categories), 'text/csv');
  return SKIP;
};

/* ---------------- 匯入確認 ---------------- */
SHEETS.import = () => {
  const s = UI.sheet;
  const m = s.summary;
  return viewSheet({
    title: '匯入備份',
    body: html`<div class="stack loose">
      <div class="card flat tint stack tight"><b>備份內容摘要</b>
        ${m.exportedAt ? html`<span class="small">匯出時間：${localTime(m.exportedAt)}</span>` : ''}
        <span class="small">成員 ${m.members} 位 · 帳本 ${m.ledgers} 本 · 帳目 ${m.expenses} 筆 · 還款 ${m.settlements} 筆 · 模板 ${m.templates} 個</span></div>
      <button class="btn primary block" data-act="im_run" data-mode="merge">合併（保留現有資料，只加入新的）</button>
      <button class="btn rose block" data-act="im_run" data-mode="replace">覆蓋個人紀錄與設定（群組只會加入、不會刪除）</button>
    </div>`,
  });
};
ACT.im_run = (d) => {
  if (d.mode === 'replace' && !confirm('覆蓋會用備份取代你目前的個人收支、帳戶、分類與設定，確定嗎？')) return SKIP;
  A.importData(UI.sheet.data, d.mode);
  closeSheet();
  toast(d.mode === 'replace' ? '已用備份覆蓋個人資料' : '已合併備份資料');
};

/* ---------------- 模板 ---------------- */
ACT.openTemplate = (d) => {
  const t = d && d.id ? D.templates.find((x) => x.id === d.id) : null;
  openSheet({ type: 'template', id: t ? t.id : null, draft: t ? JSON.parse(JSON.stringify(t)) : { name: '', emoji: '🍱' } });
};
SHEETS.template = () => {
  const s = UI.sheet;
  const d = s.draft;
  const ledger = d.ledgerId ? Q.ledger(d.ledgerId) : null;
  const payerValue = !d.paidBy ? '' : d.paidBy.kind === 'fund' ? FUND_ID : d.paidBy.payers.length === 1 ? d.paidBy.payers[0].memberId : 'MULTI';
  const splitName = d.split ? { equal: '均分', exact: '指定金額', shares: '按份數', items: '逐項明細' }[d.split.mode] : '';
  return viewSheet({
    title: s.id ? '編輯模板' : '新增模板',
    body: html`<div class="stack loose">
      <div class="row" style="align-items:flex-end">
        <label class="field"><span>圖示</span><input class="input center" style="width:70px;font-size:1.4rem" maxlength="4" data-fid="tp-emoji" data-input="tp_emoji" value="${d.emoji || ''}"></label>
        <label class="field grow"><span>模板名稱</span><input class="input" data-fid="tp-name" data-input="tp_name" value="${d.name || ''}" placeholder="例如：早餐均分"></label>
      </div>
      <label class="field"><span>綁定帳本</span><select class="input" data-change="tp_ledger"><option value="">不綁定（用目前的帳本）</option>
        ${D.ledgers.filter((l) => !l.archived || l.id === d.ledgerId).map((l) => html`<option value="${l.id}" ${l.id === d.ledgerId ? 'selected' : ''}>${l.name}</option>`)}</select></label>
      <label class="field"><span>帳目名稱</span><input class="input" data-fid="tp-title" data-input="tp_title" value="${d.title || ''}" placeholder="預設同模板名稱"></label>
      <div class="grid2">
        <label class="field"><span>分類</span><select class="input" data-change="tp_cat"><option value="">預設</option>${Q.categories().map((c) => html`<option value="${c.id}" ${c.id === d.categoryId ? 'selected' : ''}>${c.emoji} ${c.name}</option>`)}</select></label>
        <label class="field"><span>預設金額</span>${numInput({ fid: 'tp-amount', act: 'tp_amount', value: d.defaultAmount })}</label>
      </div>
      ${
        ledger
          ? html`<label class="field"><span>付款人</span><select class="input" data-change="tp_payer">
                <option value="">記帳時預設（我）</option>
                ${ledger.memberIds.map((id) => html`<option value="${id}" ${id === payerValue ? 'selected' : ''}>${Q.name(id)}</option>`)}
                ${ledger.fund && ledger.fund.enabled ? html`<option value="${FUND_ID}" ${payerValue === FUND_ID ? 'selected' : ''}>公基金</option>` : ''}
                ${payerValue === 'MULTI' ? html`<option value="MULTI" selected>多人合付（沿用原設定）</option>` : ''}
              </select></label>
              <label class="field"><span>分法</span><select class="input" data-change="tp_split">
                <option value="all" ${d.split ? '' : 'selected'}>帳本全員均分</option>
                ${s.originalSplit || d.split ? html`<option value="keep" ${d.split ? 'selected' : ''}>沿用存檔時的分法（${splitName || '原設定'}）</option>` : ''}
              </select></label>`
          : html`<p class="tiny muted">綁定帳本後可以指定付款人與分法。</p>`
      }
    </div>`,
    footer: html`<div class="row">${s.id ? html`<button class="btn rose" aria-label="刪除模板" data-act="tp_delete">${icon('trash', 18)}</button>` : ''}<button class="btn primary grow lg" data-act="tp_save">儲存</button></div>`,
  });
};
const TP = () => UI.sheet.draft;
ACT.tp_emoji = (v) => {
  TP().emoji = v;
  return SKIP;
};
ACT.tp_name = (v) => {
  TP().name = v;
  return SKIP;
};
ACT.tp_title = (v) => {
  TP().title = v || undefined;
  return SKIP;
};
ACT.tp_amount = (v) => {
  const n = parseNum(v);
  TP().defaultAmount = n > 0 ? n : undefined;
  return SKIP;
};
ACT.tp_ledger = (v) => {
  TP().ledgerId = v || undefined;
  TP().paidBy = undefined;
  TP().split = undefined;
};
ACT.tp_cat = (v) => (TP().categoryId = v || undefined);
ACT.tp_payer = (v) => {
  if (v === 'MULTI') return;
  TP().paidBy = !v ? undefined : v === FUND_ID ? { kind: 'fund' } : { kind: 'members', payers: [{ memberId: v, amount: TP().defaultAmount || 0 }] };
};
ACT.tp_split = (v) => {
  if (v === 'all') {
    if (TP().split) UI.sheet.originalSplit = TP().split;
    TP().split = undefined;
  } else TP().split = UI.sheet.originalSplit || TP().split;
};
ACT.tp_save = () => {
  const d = TP();
  if (!(d.name || '').trim()) return toast('請輸入模板名稱');
  A.upsertTemplate({ ...d, id: UI.sheet.id || undefined, name: d.name.trim(), emoji: d.emoji || '⭐' });
  closeSheet();
  toast('已儲存模板');
};
ACT.tp_delete = () => {
  if (!confirm('刪除這個模板？相關的週期性帳目也會一併刪除。')) return SKIP;
  A.deleteTemplate(UI.sheet.id);
  closeSheet();
};

/* ---------------- 常用商品 ---------------- */
ACT.openItem = (d) => {
  const it = d && d.id ? D.frequentItems.find((x) => x.id === d.id) : null;
  openSheet({ type: 'item', id: it ? it.id : null, draft: it ? { ...it } : { name: '', price: 0 } });
};
SHEETS.item = () => {
  const s = UI.sheet;
  const d = s.draft;
  return viewSheet({
    title: s.id ? '編輯常用商品' : '新增常用商品',
    body: html`<div class="stack loose">
      <label class="field"><span>名稱</span><input class="input" data-fid="fi-name" data-input="fi_name" value="${d.name}" placeholder="例如：珍珠奶茶"></label>
      <label class="field"><span>預設單價</span>${numInput({ fid: 'fi-price', act: 'fi_price', value: d.price, decimal: true })}</label>
      <label class="field"><span>分類</span><select class="input" data-change="fi_cat"><option value="">不指定</option>${Q.categories().map((c) => html`<option value="${c.id}" ${c.id === d.categoryId ? 'selected' : ''}>${c.emoji} ${c.name}</option>`)}</select></label>
    </div>`,
    footer: html`<div class="row">${s.id ? html`<button class="btn rose" aria-label="刪除常用商品" data-act="fi_delete">${icon('trash', 18)}</button>` : ''}<button class="btn primary grow lg" data-act="fi_save">儲存</button></div>`,
  });
};
ACT.fi_name = (v) => {
  UI.sheet.draft.name = v;
  return SKIP;
};
ACT.fi_price = (v) => {
  UI.sheet.draft.price = parseNum(v, true);
  return SKIP;
};
ACT.fi_cat = (v) => (UI.sheet.draft.categoryId = v || undefined);
ACT.fi_save = () => {
  const d = UI.sheet.draft;
  if (!d.name.trim()) return toast('請輸入名稱');
  A.upsertFrequentItem({ ...d, id: UI.sheet.id || undefined, name: d.name.trim() });
  closeSheet();
};
ACT.fi_delete = () => {
  A.deleteFrequentItem(UI.sheet.id);
  closeSheet();
};

/* ---------------- 分類 ---------------- */
ACT.openCategory = (d) => {
  const c = d && d.id ? Q.category(d.id) : null;
  const kind = (c && c.kind) || (d && d.kind) || 'expense';
  // 從記帳畫面點「新增分類」：存好後回到記帳畫面
  const back = UI.sheet && UI.sheet.type === 'tx' ? UI.sheet : null;
  openSheet({
    type: 'category',
    id: c ? c.id : null,
    moveTo: '',
    back,
    draft: c ? { ...c, kind } : { name: '', emoji: kind === 'income' ? '💰' : '✨', color: MEMBER_COLORS[D.categories.length % MEMBER_COLORS.length], kind },
  });
};
SHEETS.category = () => {
  const s = UI.sheet;
  const d = s.draft;
  const others = Q.categories(d.kind).filter((c) => c.id !== s.id);
  const used = s.id ? D.expenses.filter((e) => e.categoryId === s.id).length + D.txs.filter((t) => t.categoryId === s.id).length : 0;
  return viewSheet({
    title: s.id ? '編輯分類' : d.kind === 'income' ? '新增收入分類' : '新增支出分類',
    body: html`<div class="stack loose">
      <div class="row" style="align-items:flex-end">
        <label class="field"><span>圖示</span><input class="input center" style="width:70px;font-size:1.4rem" maxlength="4" data-fid="ct-emoji" data-input="ct_emoji" value="${d.emoji}"></label>
        <label class="field grow"><span>名稱</span><input class="input" maxlength="10" data-fid="ct-name" data-input="ct_name" value="${d.name}"></label>
      </div>
      <div class="field"><span>顏色</span><div class="chips">${MEMBER_COLORS.map(
        (c) => html`<button type="button" class="avatar color-pick ${d.color === c ? 'on' : ''}" aria-label="顏色 ${c}" data-act="ct_color" data-v="${c}" style="width:34px;height:34px;background:${c}"></button>`,
      )}</div></div>
      ${
        s.id && others.length
          ? html`<div class="card flat stack" style="background:var(--warn-bg)"><b>刪除分類</b>
              <p class="small">這個分類有 ${used} 筆帳目，刪除前請選擇要移到哪個分類：</p>
              <div class="row"><select class="input sm grow" data-change="ct_moveTo"><option value="">選擇分類</option>${others.map((c) => html`<option value="${c.id}" ${c.id === s.moveTo ? 'selected' : ''}>${c.emoji} ${c.name}</option>`)}</select>
                <button class="btn sm rose" data-act="ct_delete" ${s.moveTo ? '' : 'disabled'}>${icon('trash', 16)} 刪除</button></div></div>`
          : ''
      }
    </div>`,
    footer: html`<button class="btn primary block lg" data-act="ct_save">儲存</button>`,
  });
};
ACT.ct_emoji = (v) => {
  UI.sheet.draft.emoji = v;
  return SKIP;
};
ACT.ct_name = (v) => {
  UI.sheet.draft.name = v;
  return SKIP;
};
ACT.ct_color = (d) => (UI.sheet.draft.color = d.v);
ACT.ct_moveTo = (v) => (UI.sheet.moveTo = v);
ACT.ct_save = () => {
  const s = UI.sheet;
  const d = s.draft;
  if (!d.name.trim() || !d.emoji.trim()) return toast('請輸入名稱與圖示');
  if (s.id) A.updateCategory(s.id, { name: d.name.trim(), emoji: d.emoji.trim(), color: d.color });
  else {
    const id = A.addCategory({ name: d.name.trim(), emoji: d.emoji.trim(), color: d.color, kind: d.kind || 'expense' });
    if (s.back) s.back.form.categoryId = id;
  }
  if (s.back) UI.sheet = s.back;
  else closeSheet();
};
ACT.ct_delete = () => {
  A.deleteCategory(UI.sheet.id, UI.sheet.moveTo);
  closeSheet();
  toast('已刪除分類並移動帳目');
};

/* ---------------- 週期性 ---------------- */
ACT.openRule = (d) => {
  const r = d && d.id ? D.recurring.find((x) => x.id === d.id) : null;
  const t0 = Q.templates()[0];
  openSheet({ type: 'rule', id: r ? r.id : null, original: r, draft: r ? { ...r } : { templateId: t0 ? t0.id : '', frequency: 'monthly', dayOfPeriod: 1, active: true } });
};
SHEETS.rule = () => {
  const s = UI.sheet;
  const d = s.draft;
  const t = D.templates.find((x) => x.id === d.templateId);
  const problem = !t ? '請選擇模板' : !t.ledgerId ? '這個模板沒有綁定帳本' : !t.defaultAmount ? '這個模板沒有設定預設金額' : null;
  return viewSheet({
    title: s.id ? '編輯週期性帳目' : '新增週期性帳目',
    body: html`<div class="stack loose">
      <label class="field"><span>使用模板</span><select class="input" data-change="ru_tpl">${Q.templates().map((x) => html`<option value="${x.id}" ${x.id === d.templateId ? 'selected' : ''}>${x.emoji} ${x.name}</option>`)}</select></label>
      ${problem ? html`<div class="notice small">${problem}，請先到模板設定補上。</div>` : ''}
      ${segment('ru_freq', d.frequency, [
        { value: 'monthly', label: '每月' },
        { value: 'weekly', label: '每週' },
      ])}
      ${
        d.frequency === 'monthly'
          ? html`<label class="field"><span>每月幾號（遇到小月會改成月底）</span><select class="input" data-change="ru_day">${Array.from({ length: 31 }, (_, i) => i + 1).map((n) => html`<option value="${n}" ${n === d.dayOfPeriod ? 'selected' : ''}>${n} 日</option>`)}</select></label>`
          : html`<label class="field"><span>每週幾</span><select class="input" data-change="ru_day">${[1, 2, 3, 4, 5, 6, 0].map((n) => html`<option value="${n}" ${n === d.dayOfPeriod ? 'selected' : ''}>星期${WEEK[n]}</option>`)}</select></label>`
      }
      ${switchEl('ru_active', d.active, '啟用')}
      ${s.original ? html`<p class="small muted">下次產生日期：${s.original.nextDate}</p>` : ''}
    </div>`,
    footer: html`<div class="row">${s.id ? html`<button class="btn rose" aria-label="刪除週期性帳目" data-act="ru_delete">${icon('trash', 18)}</button>` : ''}<button class="btn primary grow lg" data-act="ru_save">儲存</button></div>`,
  });
};
ACT.ru_tpl = (v) => (UI.sheet.draft.templateId = v);
ACT.ru_freq = (d) => {
  UI.sheet.draft.frequency = d.v;
  UI.sheet.draft.dayOfPeriod = 1;
};
ACT.ru_day = (v) => (UI.sheet.draft.dayOfPeriod = Number(v));
ACT.ru_active = (v) => (UI.sheet.draft.active = v);
ACT.ru_save = () => {
  const s = UI.sheet;
  const d = s.draft;
  const t = D.templates.find((x) => x.id === d.templateId);
  if (!t || !t.ledgerId || !t.defaultAmount) return toast('模板需要綁定帳本並設定預設金額');
  const o = s.original;
  const changed = !o || o.frequency !== d.frequency || o.dayOfPeriod !== d.dayOfPeriod;
  A.upsertRecurring({ ...d, id: s.id || undefined, nextDate: changed ? firstRecurringDate(d) : o.nextDate });
  closeSheet();
  const created = A.runDueRecurring();
  toast(created.length ? `已儲存，並建立了 ${created.length} 筆到期帳目` : '已儲存週期性帳目');
};
ACT.ru_delete = () => {
  A.deleteRecurring(UI.sheet.id);
  closeSheet();
};
