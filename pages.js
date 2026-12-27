/* =====================================================================
 * 一起記 — 頁面：帳本列表、帳本內頁（明細／公基金／結算／統計）、成員、全域統計
 * ===================================================================== */
'use strict';

/* =============================== 帳本列表 =============================== */

function viewLedgersPage() {
  const byNew = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');
  const active = D.ledgers.filter((l) => !l.archived).sort(byNew);
  const archived = D.ledgers.filter((l) => l.archived).sort(byNew);
  const invites = (typeof CLOUD !== 'undefined' ? CLOUD.invites : []).filter((i) => !Q.ledger(i.gid));
  return html`
    <div class="page-head">
      <h1>群組</h1>
      <button class="btn sm" data-act="go" data-route="members">${icon('users', 18)} 成員</button>
      <button class="btn primary sm" data-act="openLedgerForm">${icon('plus', 18)} 建立群組</button>
    </div>
    ${invites.map(
      (i) => html`<div class="card invite-card stack tight mb">
        <div class="row">${icon('userPlus', 22)}<div class="grow"><b>有人邀請你加入「${i.name}」</b><div class="tiny muted">已有 ${i.memberCount} 人加入</div></div></div>
        <div class="row"><button class="btn sm ghost" data-act="inv_decline" data-id="${i.gid}">略過</button><button class="btn sm primary grow" data-act="inv_accept" data-id="${i.gid}">加入群組</button></div>
      </div>`,
    )}
    <p class="small muted mb">跟室友、朋友、旅伴一起記的帳放在群組裡。邀請朋友用 Google 帳號加入後，大家記的帳會即時同步。</p>
    ${templateBar()}
    ${
      active.length === 0
        ? emptyState('還沒有群組，建立一個，再邀請朋友加入吧！', html`<button class="btn primary" data-act="openLedgerForm">${icon('plus', 18)} 建立群組</button>`)
        : html`<div class="stack loose">${active.map(ledgerCard)}</div>`
    }
    ${
      archived.length
        ? html`<div class="mt">
            <button class="btn ghost sm mt" data-act="toggleArchivedLedgers">${icon('archive', 18)} 已封存群組（${archived.length}）</button>
            ${UI.showArchivedLedgers ? html`<div class="stack mt expand">${archived.map(ledgerCard)}</div>` : ''}
          </div>`
        : ''
    }`;
}
ACT.toggleArchivedLedgers = () => (UI.showArchivedLedgers = !UI.showArchivedLedgers);
ACT.inv_accept = (d) => {
  const inv = CLOUD.invites.find((i) => i.gid === d.id);
  acceptEmailInvite(d.id)
    .then(() => toast(`已加入「${inv ? inv.name : '群組'}」`))
    .catch((e) => syncError(e, 'accept'));
  return SKIP;
};
ACT.inv_decline = (d) => {
  declineEmailInvite(d.id).catch((e) => syncError(e, 'decline'));
};

function ledgerCard(l) {
  const exps = Q.ledgerExpenses(l.id);
  const total = exps.reduce((s, e) => s + e.amount, 0);
  const me = Q.me(l);
  const mine = me && l.memberIds.includes(me) ? computeBalances(l, D.expenses, D.settlements).members.find((m) => m.memberId === me) : null;
  const ms = l.memberIds.map(Q.member).filter(Boolean);
  return html`<div class="card clickable stack" style="background:${l.type === 'trip' ? 'var(--primary-light)' : 'var(--white)'};${l.archived ? 'opacity:.7' : ''}" data-act="go" data-route="ledger" data-id="${l.id}" data-tab="list" role="link" tabindex="0">
    <div class="row">
      ${icon(l.type === 'trip' ? 'plane' : 'house', 24)}
      <h3 class="grow ellipsis">${l.name}</h3>
      ${l.type === 'trip' && l.startDate ? html`<span class="small muted">${shortDate(l.startDate)}${l.endDate ? '–' + shortDate(l.endDate) : ''}</span>` : ''}
    </div>
    <div class="row between">${avatarStack(ms)}<span class="small muted">${(l.memberUids || []).length > 1 ? `👥 ${(l.memberUids || []).length} 人同步中 · ` : ''}${exps.length} 筆</span></div>
    <div class="row between" style="align-items:flex-end">
      <div><div class="tiny muted b">總支出</div>${moneyEl(total, { cls: 'big-number' })}</div>
      ${
        mine
          ? html`<div style="text-align:right"><div class="tiny muted b">${mine.net > 0 ? '我可以拿回' : mine.net < 0 ? '我還要付' : '我的淨額'}</div>
            ${moneyEl(Math.abs(mine.net), { tone: mine.net > 0 ? 'pos' : mine.net < 0 ? 'neg' : '', cls: 'title-font' })}</div>`
          : ''
      }
    </div>
  </div>`;
}

function templateBar(ledgerId) {
  const list = Q.templates().filter((t) => !ledgerId || !t.ledgerId || t.ledgerId === ledgerId);
  if (!list.length) return '';
  return html`<div class="hscroll">${list.map(
    (t) => html`<button class="template-btn" data-act="useTemplate" data-id="${t.id}" data-ledger="${ledgerId || ''}"><span class="e">${t.emoji}</span><span class="small">${t.name}</span></button>`,
  )}</div>`;
}
ACT.useTemplate = (d) => {
  const t = D.templates.find((x) => x.id === d.id);
  const fallback = D.ledgers.filter((l) => !l.archived).slice(-1)[0];
  const ledgerId = d.ledger || (t && t.ledgerId) || (fallback && fallback.id);
  if (!ledgerId) {
    toast('請先建立一個帳本');
    return SKIP;
  }
  openExpense({ ledgerId, templateId: d.id });
};

/* =============================== 帳本建立／編輯 =============================== */

ACT.openLedgerForm = (d) => {
  const l = d && d.id ? Q.ledger(d.id) : null;
  const me = Q.me();
  openSheet({
    type: 'ledgerForm',
    editingId: l ? l.id : null,
    newName: '',
    draft: l
      ? JSON.parse(JSON.stringify(l))
      : { name: '', type: 'daily', memberIds: me && Q.member(me) && !Q.member(me).archived ? [me] : [], foreignCurrencies: [] },
  });
};

SHEETS.ledgerForm = () => {
  const s = UI.sheet;
  const d = s.draft;
  const visible = Q.visibleMembers();
  const selectable = D.members.filter((m) => d.memberIds.includes(m.id) || (!m.archived && visible.includes(m)));
  const fund = d.fund;
  const body = html`<div class="stack loose">
    <label class="field"><span>群組名稱</span>
      <input class="input" data-fid="lf-name" data-input="lf_name" maxlength="30" value="${d.name}" placeholder="${d.type === 'trip' ? '例如：沖繩四天三夜' : '例如：室友生活費'}"></label>
    <div class="field"><span>類型</span>${segment('lf_type', d.type, [
      { value: 'daily', label: '🏠 日常' },
      { value: 'trip', label: '✈️ 旅行' },
    ])}</div>
    <div class="field"><span>成員</span>
      ${
        D.presets.length
          ? html`<div class="chips mb">${D.presets.map((p) => html`<button type="button" class="chip text" style="background:var(--tea)" data-act="lf_preset" data-id="${p.id}">＋ ${p.name}</button>`)}</div>`
          : ''
      }
      ${selectable.length ? memberChips('lf_member', selectable, d.memberIds) : html`<p class="small muted">還沒有成員，直接在下面輸入名字加入。</p>`}
      <div class="row mt">
        <input class="input sm grow" data-fid="lf-new" data-input="lf_newName" data-enter="lf_addNew" placeholder="新成員名字" value="${s.newName}">
        <button class="btn sm" type="button" data-act="lf_addNew">${icon('userPlus', 16)} 加入</button>
      </div>
      <p class="tiny muted">先把一起分帳的人加進名單（朋友沒用 App 也可以記）。建立後按「邀請朋友」，朋友登入就能一起即時記帳。</p>
    </div>
    ${
      d.type === 'trip'
        ? html`<div class="field"><span>旅行日期${tripDays(d.startDate, d.endDate) ? html`<span class="muted small" style="font-weight:500">　共 ${tripDays(d.startDate, d.endDate)} 天</span>` : ''}</span>
            <div class="date-range">
              <label class="date-box"><span class="tiny muted">出發</span><input class="input" type="date" data-change="lf_start" value="${d.startDate || ''}" aria-label="出發日"></label>
              <span class="date-arrow" aria-hidden="true">${icon('right', 20)}</span>
              <label class="date-box"><span class="tiny muted">回程</span><input class="input" type="date" data-change="lf_end" value="${d.endDate || ''}" min="${d.startDate || ''}" aria-label="回程日"></label>
            </div>
          </div>
          <div class="field"><span>外幣與匯率（1 外幣 ＝ ? 台幣）</span>
            ${d.foreignCurrencies.map(
              (c, i) => html`<div class="row">
                <select class="input sm" style="width:130px" data-change="lf_curCode" data-i="${i}">
                  ${COMMON_CURRENCIES.map((x) => html`<option value="${x.code}" ${x.code === c.code ? 'selected' : ''}>${x.code} ${x.name}</option>`)}
                </select>
                ${numInput({ fid: 'lf-rate-' + i, act: 'lf_curRate', value: c.rateToBase, cls: 'sm grow', decimal: true, label: '匯率', extra: `data-i="${i}"` })}
                <button class="icon-btn" type="button" aria-label="移除幣別" data-act="lf_curDel" data-i="${i}">${icon('trash', 18)}</button>
              </div>`,
            )}
            <div><button class="btn sm" type="button" data-act="lf_curAdd">${icon('plus', 16)} 新增幣別</button></div>
            <p class="tiny muted">預設匯率僅供參考，請依實際換匯匯率修改。</p>
          </div>
          <div class="card flat tea stack">
            ${switchEl('lf_fund', fund && fund.enabled, '啟用公基金（旅行預付、途中慢慢花）')}
            ${
              fund && fund.enabled
                ? html`<label class="field"><span>保管人（實際拿著錢的人）</span>
                    <select class="input" data-change="lf_custodian">
                      <option value="">請選擇</option>
                      ${d.memberIds.map((id) => html`<option value="${id}" ${id === fund.custodianId ? 'selected' : ''}>${Q.name(id)}</option>`)}
                    </select></label>
                  <label class="field"><span>餘額提醒門檻（佔總繳交額 %）</span>
                    ${numInput({ fid: 'lf-alert', act: 'lf_alert', value: Math.round((fund.alertRatio != null ? fund.alertRatio : 0.15) * 100) })}</label>`
                : ''
            }
          </div>`
        : ''
    }
  </div>`;
  return viewSheet({
    title: s.editingId ? '編輯群組' : '建立群組',
    body,
    footer: html`<button class="btn primary block lg" data-act="lf_save">${s.editingId ? '儲存' : '建立群組'}</button>`,
  });
};

const LF = () => UI.sheet.draft;
ACT.lf_name = (v) => {
  LF().name = v;
  return SKIP;
};
ACT.lf_type = (d) => {
  LF().type = d.v;
  if (d.v === 'trip' && !LF().startDate) LF().startDate = todayStr();
};
ACT.lf_member = (d) => {
  const ids = LF().memberIds;
  LF().memberIds = ids.includes(d.id) ? ids.filter((x) => x !== d.id) : [...ids, d.id];
};
ACT.lf_preset = (d) => {
  const p = D.presets.find((x) => x.id === d.id);
  LF().memberIds = [...new Set([...LF().memberIds, ...p.memberIds])];
};
ACT.lf_newName = (v) => {
  UI.sheet.newName = v;
  return SKIP;
};
ACT.lf_addNew = () => {
  const n = (UI.sheet.newName || '').trim();
  if (!n) return SKIP;
  const existing = Q.visibleMembers().find((m) => m.name === n && !m.archived);
  const id = existing ? existing.id : A.addMember(n);
  if (!LF().memberIds.includes(id)) LF().memberIds.push(id);
  UI.sheet.newName = '';
};
ACT.lf_start = (v) => {
  const d = LF();
  d.startDate = v || undefined;
  if (v && d.endDate && d.endDate < v) d.endDate = v; // 回程不能早於出發
};
ACT.lf_end = (v) => {
  const d = LF();
  d.endDate = v || undefined;
  if (v && d.startDate && v < d.startDate) d.startDate = v;
};
/** 旅行天數（含頭尾），日期不完整時回傳 0 */
function tripDays(a, b) {
  if (!a || !b) return 0;
  const n = Math.round((new Date(b) - new Date(a)) / 86400000) + 1;
  return n > 0 && n < 1000 ? n : 0;
}
ACT.lf_curCode = (v, el) => {
  const c = LF().foreignCurrencies[Number(el.dataset.i)];
  c.code = v;
  c.rateToBase = (COMMON_CURRENCIES.find((x) => x.code === v) || { rate: 1 }).rate;
};
ACT.lf_curRate = (v, el) => {
  LF().foreignCurrencies[Number(el.dataset.i)].rateToBase = parseNum(v, true);
  return SKIP;
};
ACT.lf_curAdd = () => {
  const used = LF().foreignCurrencies.map((c) => c.code);
  const c = COMMON_CURRENCIES.find((x) => !used.includes(x.code)) || COMMON_CURRENCIES[0];
  LF().foreignCurrencies.push({ code: c.code, rateToBase: c.rate });
};
ACT.lf_curDel = (d) => LF().foreignCurrencies.splice(Number(d.i), 1);
ACT.lf_fund = (checked) => {
  const d = LF();
  const me = Q.me(d);
  d.fund = {
    enabled: checked,
    custodianId: (d.fund && d.fund.custodianId) || (d.memberIds.includes(me) ? me : d.memberIds[0] || ''),
    contributions: (d.fund && d.fund.contributions) || [],
    alertRatio: d.fund && d.fund.alertRatio != null ? d.fund.alertRatio : 0.15,
  };
};
ACT.lf_custodian = (v) => (LF().fund.custodianId = v);
ACT.lf_alert = (v) => {
  LF().fund.alertRatio = Math.max(0, Math.min(100, parseNum(v))) / 100;
  return SKIP;
};
ACT.lf_save = () => {
  const d = LF();
  if (!d.name.trim()) return toast('請輸入群組名稱');
  if (!d.memberIds.length) return toast('請至少選一位成員');
  if (d.fund && d.fund.enabled && !d.memberIds.includes(d.fund.custodianId)) return toast('請指定公基金保管人');
  // 雲端欄位由 cloud.js 管理，不跟著表單存
  const { memberUids, ownerUid, inviteCode, invitedEmails, cats, archived, ...rest } = d;
  const clean = { ...rest, name: d.name.trim(), foreignCurrencies: d.foreignCurrencies.filter((c) => c.code && c.rateToBase > 0) };
  const editingId = UI.sheet.editingId;
  closeSheet();
  if (editingId) {
    const before = Q.ledger(editingId);
    // 從名單拿掉已加入的朋友：他的 Google 帳號也一起移出群組
    const removedUids = before.memberIds
      .filter((id) => !clean.memberIds.includes(id))
      .map((id) => (Q.member(id) || {}).uid)
      .filter((u) => u && u !== Q.myUid() && (before.memberUids || []).includes(u));
    A.updateLedger(editingId, clean);
    if (removedUids.length) removeGroupUids(editingId, removedUids);
    toast('已儲存群組設定');
  } else {
    const id = A.addLedger(clean);
    go({ name: 'ledger', id, tab: 'list' });
  }
};

/* =============================== 帳本內頁 =============================== */

function viewLedgerPage(id, tab) {
  const ledger = Q.ledger(id);
  if (!ledger) return emptyState('找不到這個群組（可能還在同步，或你已經不在群組裡）', html`<button class="btn" data-act="go" data-route="ledgers">回群組列表</button>`, 'notebook');
  const synced = (ledger.memberUids || []).length;
  const fundOn = ledger.type === 'trip' && ledger.fund && ledger.fund.enabled;
  const tabs = [{ key: 'list', label: '明細' }, ...(fundOn ? [{ key: 'fund', label: '公基金' }] : []), { key: 'settle', label: '結算' }, { key: 'stats', label: '統計' }];
  const current = tab === 'fund' && !fundOn ? 'list' : tab;
  return html`
    <div class="page-head">
      <button class="icon-btn" aria-label="返回" data-act="go" data-route="ledgers">${icon('back', 20)}</button>
      <h1 class="ellipsis">${ledger.type === 'trip' ? '✈️ ' : ''}${ledger.name}</h1>
      <button class="icon-btn" aria-label="更多" data-act="openLedgerMenu" data-id="${ledger.id}">${icon('dots', 20)}</button>
    </div>
    <div class="row mb wrap">${avatarStack(ledger.memberIds.map(Q.member).filter(Boolean), 28, 8)}${ledger.archived ? html`<span class="chip text tiny">已封存</span>` : ''}
      <span class="grow tiny muted">${synced > 1 ? `👥 ${synced} 人即時同步中` : '只有你在用，邀請朋友一起記'}</span>
      <button class="btn sm invite-btn" data-act="openInvite" data-id="${ledger.id}">${icon('userPlus', 16)} 邀請朋友</button></div>
    <div class="tabs" role="tablist">${tabs.map(
      (t) => html`<button role="tab" class="${current === t.key ? 'on' : ''}" data-act="go" data-route="ledger" data-id="${ledger.id}" data-tab="${t.key}">${t.label}</button>`,
    )}</div>
    ${current === 'list' ? viewExpenseList(ledger) : ''}
    ${current === 'fund' ? viewFundTab(ledger) : ''}
    ${current === 'settle' ? viewSettleTab(ledger) : ''}
    ${current === 'stats' ? viewLedgerStats(ledger) : ''}`;
}

ACT.openLedgerMenu = (d) => openSheet({ type: 'ledgerMenu', id: d.id });
SHEETS.ledgerMenu = () => {
  const l = Q.ledger(UI.sheet.id);
  if (!l) return '';
  const owner = !l.ownerUid || l.ownerUid === Q.myUid();
  const alone = (l.memberUids || []).length <= 1;
  return viewSheet({
    title: l.name,
    body: html`<div class="stack">
      <button class="btn primary block" data-act="openInvite" data-id="${l.id}">${icon('userPlus', 20)} 邀請朋友加入</button>
      <button class="btn block" data-act="openLedgerForm" data-id="${l.id}">${icon('pencil', 20)} 編輯群組（名稱、成員、公基金）</button>
      <button class="btn block" data-act="lm_duplicate">${icon('copy', 20)} 複製群組（只複製成員與設定）</button>
      <button class="btn block" data-act="openStatement" data-id="${l.id}">🧾 個人明細表（可選期間）</button>
      <button class="btn block" data-act="lm_csv">${icon('file', 20)} 匯出 CSV</button>
      <button class="btn block" data-act="lm_archive">${icon(l.archived ? 'undo' : 'archive', 20)} ${l.archived ? '取消封存' : '封存（只從我的列表收起來）'}</button>
      ${alone ? '' : html`<button class="btn block rose" data-act="lm_leave">${icon('arrowRight', 20)} 退出群組</button>`}
      ${owner ? html`<button class="btn block rose" data-act="lm_delete">${icon('trash', 20)} 刪除群組${alone ? '' : '（所有人都會看不到）'}</button>` : ''}
    </div>`,
  });
};
ACT.lm_duplicate = () => {
  const nid = A.duplicateLedger(UI.sheet.id);
  closeSheet();
  toast('已複製群組');
  go({ name: 'ledger', id: nid, tab: 'list' });
};
ACT.lm_leave = () => {
  const l = Q.ledger(UI.sheet.id);
  if (!confirm(`確定退出「${l.name}」？\n群組和帳目會留給其他成員，你之後要再被邀請才能加入。`)) return SKIP;
  closeSheet();
  go({ name: 'ledgers' });
  leaveGroup(l.id)
    .then(() => toast(`已退出「${l.name}」`))
    .catch((e) => syncError(e, 'leave'));
};

/* ---------------- 邀請朋友 ---------------- */

ACT.openInvite = (d) => openSheet({ type: 'invite', id: d.id || UI.route.id, email: '' });
SHEETS.invite = () => {
  const s = UI.sheet;
  const l = Q.ledger(s.id);
  if (!l) return '';
  const ready = !!l.inviteCode;
  const people = l.memberIds.map(Q.member).filter(Boolean);
  return viewSheet({
    title: `邀請朋友加入「${l.name}」`,
    body: html`<div class="stack loose">
      <p class="small">朋友用 Google 帳號登入、加入群組後，大家記的帳會<b>即時同步</b>到每個人的手機，不用再互傳。</p>
      ${
        ready
          ? html`<div class="stack">
              <button class="btn block lg" style="background:#06C755;color:#fff" data-act="iv_line">${icon('share', 20)} 用 LINE 傳邀請</button>
              <div class="row"><button class="btn grow" data-act="iv_copy">${icon('copy', 18)} 複製邀請訊息</button>
                ${navigator.share ? html`<button class="btn grow" data-act="iv_native">${icon('upload', 18)} 其他 App</button>` : ''}</div>
              <details class="share-preview"><summary class="small muted">預覽邀請訊息</summary><pre>${inviteText(l)}</pre></details>
            </div>`
          : html`<div class="notice info small">群組正在上傳到雲端，稍等一下就能邀請…</div>`
      }
      <div class="stack tight">
        <h3>或用 Gmail 邀請</h3>
        <p class="tiny muted">對方用這個 Gmail 登入後，會在「群組」頁看到邀請。</p>
        <div class="row"><input class="input sm grow" type="email" inputmode="email" data-fid="iv-email" data-input="iv_email" data-enter="iv_addEmail" value="${s.email}" placeholder="friend@gmail.com">
          <button class="btn sm" data-act="iv_addEmail">${icon('plus', 16)} 邀請</button></div>
        ${(l.invitedEmails || []).map(
          (e) => html`<div class="row small"><span class="grow">✉️ ${e}<span class="tiny muted">（等待加入）</span></span>
            <button class="icon-btn plain" aria-label="取消邀請 ${e}" data-act="iv_cancelEmail" data-v="${e}">${icon('x', 16)}</button></div>`,
        )}
      </div>
      <div class="stack tight">
        <h3>成員狀態</h3>
        <div class="card flat list" style="padding:4px 10px">${people.map(
          (m) => html`<div class="list-item">${avatar(m, 30)}<span class="grow b">${m.name}${m.uid === Q.myUid() ? '（我）' : ''}</span>
            <span class="tiny ${m.uid ? 'pos b' : 'muted'}">${m.uid ? '✓ 已加入' : '還沒加入'}</span></div>`,
        )}</div>
        <p class="tiny muted">「還沒加入」的人也可以照常記帳；他加入時選「我是○○」，就會接手這個名字的帳。</p>
      </div>
    </div>`,
  });
};
ACT.iv_line = () => {
  window.open('https://line.me/R/msg/text/?' + encodeURIComponent(inviteText(Q.ledger(UI.sheet.id))), '_blank', 'noopener');
  return SKIP;
};
ACT.iv_copy = () => {
  const text = inviteText(Q.ledger(UI.sheet.id));
  const fallback = () => prompt('請手動複製以下文字', text);
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => toast('已複製邀請訊息，貼到 LINE 給朋友吧'), fallback);
  else fallback();
  return SKIP;
};
ACT.iv_native = () => {
  navigator.share({ text: inviteText(Q.ledger(UI.sheet.id)) }).catch(() => {});
  return SKIP;
};
ACT.iv_email = (v) => {
  UI.sheet.email = v;
  return SKIP;
};
ACT.iv_addEmail = () => {
  const s = UI.sheet;
  const email = (s.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('請輸入正確的 email');
  if (CLOUD.user && email === CLOUD.user.email) return toast('這是你自己的 email 喔');
  s.email = '';
  sendGroupInviteEmail(s.id, email)
    .then(() => toast(`已邀請 ${email}`))
    .catch((e) => syncError(e, 'invite'));
};
ACT.iv_cancelEmail = (d) => {
  cancelGroupInviteEmail(UI.sheet.id, d.v).catch((e) => syncError(e, 'invite'));
  return SKIP;
};
ACT.lm_csv = () => {
  const l = Q.ledger(UI.sheet.id);
  downloadText(`${l.name}.csv`, ledgerCsv(l, D.expenses, D.members, D.categories), 'text/csv');
  closeSheet();
};
ACT.lm_archive = () => {
  const l = Q.ledger(UI.sheet.id);
  A.updateLedger(l.id, { archived: !l.archived });
  closeSheet();
  toast(l.archived ? '已取消封存' : '已封存（其他成員不受影響）');
};
ACT.lm_delete = () => {
  const l = Q.ledger(UI.sheet.id);
  const others = (l.memberUids || []).length - 1;
  if (!confirm(`確定永久刪除「${l.name}」與其中所有帳目？${others > 0 ? `\n其他 ${others} 位成員也會看不到。` : ''}此動作無法復原。`)) return SKIP;
  closeSheet();
  go({ name: 'ledgers' });
  deleteGroup(l.id)
    .then(() => toast(`已刪除「${l.name}」`))
    .catch((e) => syncError(e, 'delete'));
};

/* ---------------- 明細 ---------------- */

const EMPTY_FILTERS = { q: '', memberId: '', categoryId: '', payerId: '', from: '', to: '', fundOnly: false };

function filterExpenses(all, f) {
  const q = f.q.trim().toLowerCase();
  return all
    .filter((e) => {
      if (q && ![e.title, e.note || '', ...e.tags].some((t) => t.toLowerCase().includes(q))) return false;
      if (f.categoryId && e.categoryId !== f.categoryId) return false;
      if (f.memberId && !e.shares.some((s) => s.memberId === f.memberId)) return false;
      if (f.payerId === FUND_ID && e.paidBy.kind !== 'fund') return false;
      if (f.payerId && f.payerId !== FUND_ID && !(e.paidBy.kind === 'members' && e.paidBy.payers.some((p) => p.memberId === f.payerId))) return false;
      if (f.fundOnly && e.paidBy.kind !== 'fund') return false;
      if (f.from && e.date < f.from) return false;
      if (f.to && e.date > f.to) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

function groupByDate(list) {
  const groups = [];
  for (const e of list) {
    const last = groups[groups.length - 1];
    if (last && last.date === e.date) last.items.push(e);
    else groups.push({ date: e.date, items: [e] });
  }
  return groups;
}

function viewExpenseList(ledger) {
  const f = UI.filters || (UI.filters = { ...EMPTY_FILTERS });
  const all = Q.ledgerExpenses(ledger.id);
  const list = filterExpenses(all, f);
  const me = Q.me(ledger);
  const total = all.reduce((s, e) => s + e.amount, 0);
  const filtered = JSON.stringify(f) !== JSON.stringify(EMPTY_FILTERS);
  const myTotal = me ? all.reduce((s, e) => s + ((e.shares.find((x) => x.memberId === me) || {}).amount || 0), 0) : 0;
  const members = ledger.memberIds.map(Q.member).filter(Boolean);
  const cats = Q.categories();
  const opt = (v, label, cur) => html`<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;

  return html`
    ${templateBar(ledger.id)}
    <div class="card tint row between mb">
      <div><div class="tiny muted b">總支出</div>${moneyEl(total, { cls: 'big-number' })}</div>
      ${me && ledger.memberIds.includes(me) ? html`<div style="text-align:right"><div class="tiny muted b">我的負擔</div>${moneyEl(myTotal, { cls: 'title-font' })}</div>` : ''}
    </div>
    <div class="row mb">
      <div class="search-box">${icon('search', 18)}<input class="input" data-fid="f-q" data-input="f_q" placeholder="搜尋名稱、備註、標籤" value="${f.q}"></div>
      <button class="icon-btn" style="width:46px;height:46px;${filtered ? 'background:var(--primary-light)' : ''}" aria-label="篩選" aria-expanded="${UI.showFilters}" data-act="toggleFilters">${icon('funnel', 20)}</button>
    </div>
    ${
      UI.showFilters
        ? html`<div class="card flat stack expand mb">
            <div class="grid2">
              <select class="input sm" data-change="f_set" data-k="memberId" aria-label="成員">${opt('', '所有成員', f.memberId)}${members.map((m) => opt(m.id, `${m.name} 有分攤`, f.memberId))}</select>
              <select class="input sm" data-change="f_set" data-k="categoryId" aria-label="分類">${opt('', '所有分類', f.categoryId)}${cats.map((c) => opt(c.id, `${c.emoji} ${c.name}`, f.categoryId))}</select>
              <select class="input sm" data-change="f_set" data-k="payerId" aria-label="付款人">${opt('', '所有付款人', f.payerId)}${members.map((m) => opt(m.id, `${m.name} 付的`, f.payerId))}${ledger.fund ? opt(FUND_ID, '公基金付的', f.payerId) : ''}</select>
              ${ledger.fund ? html`<label class="chip text" style="justify-content:center"><input type="checkbox" data-change="f_fundOnly" ${f.fundOnly ? 'checked' : ''}> 只看公基金支付</label>` : html`<span></span>`}
              <input class="input sm" type="date" data-change="f_set" data-k="from" value="${f.from}" aria-label="開始日期">
              <input class="input sm" type="date" data-change="f_set" data-k="to" value="${f.to}" aria-label="結束日期">
            </div>
            ${
              filtered
                ? html`<div class="row between"><span class="small">符合 ${list.length} 筆，共 <b class="num">${money(list.reduce((s, e) => s + e.amount, 0))}</b></span>
                    <button class="btn sm" data-act="f_clear">${icon('x', 16)} 清除</button></div>`
                : ''
            }
          </div>`
        : ''
    }
    ${
      all.length === 0
        ? emptyState('這本帳還沒有任何帳目，按右下角的 ＋ 記第一筆吧！')
        : list.length === 0
          ? emptyState('沒有符合條件的帳目', '', 'notebook')
          : groupByDate(list).map(
              (g) => html`<div class="date-group">
                <div class="row between"><span class="date-label">${dateLabel(g.date)}</span><span class="small muted num">${money(g.items.reduce((s, e) => s + e.amount, 0))}</span></div>
                <div class="card" style="padding:6px">${g.items.map((e) => expenseRow(e, me))}</div>
              </div>`,
            )
    }
    ${all.length ? html`<p class="tiny muted center mt">提示：手機上把帳目往左滑可以編輯或刪除；點一下也能編輯</p>` : ''}`;
}

function expenseRow(e, me) {
  const c = Q.category(e.categoryId);
  const mine = me ? (e.shares.find((s) => s.memberId === me) || {}).amount || 0 : 0;
  const payer =
    e.paidBy.kind === 'fund'
      ? html`${fundAvatar(20)} 公基金`
      : html`<span class="avatar-stack">${e.paidBy.payers.map((p) => avatar(Q.member(p.memberId), 20))}</span>${e.paidBy.payers.length === 1 ? `${Q.name(e.paidBy.payers[0].memberId)} 付` : '多人合付'}`;
  const content = html`<div class="list-item" style="cursor:pointer;padding:10px 8px" data-act="editExpense" data-id="${e.id}">
    <span class="emoji-badge" style="background:${c ? c.color : 'var(--tea)'}">${c ? c.emoji : '📌'}</span>
    <div class="grow">
      <div class="ellipsis b">${e.title}</div>
      <div class="row small muted" style="gap:6px">${payer}${e.currency !== 'TWD' ? html`<span>· ${e.currency}</span>` : ''}${e.tags.length ? html`<span class="ellipsis">· ${e.tags.join(' ')}</span>` : ''}</div>
    </div>
    <div style="text-align:right"><div class="num">${money(e.amount)}</div>${me && mine ? html`<div class="tiny muted num">我 ${money(mine, { prefix: false })}</div>` : ''}</div>
  </div>`;
  return swipeRow(e.id, content, [
    { label: '編輯', icon: 'pencil', color: 'var(--primary)', act: 'editExpense', id: e.id },
    { label: '刪除', icon: 'trash', color: 'var(--rose)', act: 'deleteExpense', id: e.id },
  ]);
}

ACT.toggleFilters = () => (UI.showFilters = !UI.showFilters);
ACT.f_q = (v) => (UI.filters.q = v);
ACT.f_set = (v, el) => (UI.filters[el.dataset.k] = v);
ACT.f_fundOnly = (v) => (UI.filters.fundOnly = v);
ACT.f_clear = () => (UI.filters = { ...EMPTY_FILTERS });
ACT.editExpense = (d) => {
  UI.swipeOpen = null;
  openExpense({ expenseId: d.id });
};
ACT.deleteExpense = (d) => {
  UI.swipeOpen = null;
  const removed = A.deleteExpense(d.id);
  if (removed) toast(`已刪除「${removed.title}」`, { actionLabel: '復原', onAction: () => A.restoreExpense(removed), ms: 5000 });
};

/* ---------------- 公基金 ---------------- */

function viewFundTab(ledger) {
  const fund = ledger.fund;
  const st = computeFundStats(ledger, D.expenses, D.settlements);
  const custodian = Q.member(fund.custodianId);
  const spentPct = st.contributed > 0 ? Math.min(100, (st.spent / st.contributed) * 100) : 0;
  const balPct = st.contributed > 0 ? Math.max(0, 100 - spentPct) : 0;
  const fundExps = Q.ledgerExpenses(ledger.id)
    .filter((e) => e.paidBy.kind === 'fund')
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const contribs = [...fund.contributions].sort((a, b) => b.date.localeCompare(a.date));

  return html`<div class="stack loose">
    <div class="card" style="background:var(--tea-bg)">
      <div class="row between wrap">
        <div><div class="tiny muted b">目前餘額（保管人手上應有的現金）</div>${moneyEl(st.balance, { cls: 'big-number ' + (st.balance < 0 ? 'neg' : '') })}</div>
        <div class="row small" style="gap:6px">${avatar(custodian, 28)}<span>保管人：${custodian ? custodian.name : '未指定'}</span></div>
      </div>
      <div class="progress mt" role="img" aria-label="已花費 ${Math.round(spentPct)}%">
        <div style="width:${spentPct}%;background:var(--rose)"></div><div style="width:${balPct}%;background:var(--tea)"></div>
      </div>
      <div class="stat-grid mt">
        <div class="stat"><div class="label">已繳總額</div><div class="value num">${money(st.contributed, { prefix: false })}</div></div>
        <div class="stat"><div class="label"><span class="legend"><span class="dot" style="background:var(--rose)"></span></span>已花費</div><div class="value num">${money(st.spent, { prefix: false })}</div></div>
        <div class="stat"><div class="label"><span class="legend"><span class="dot" style="background:var(--tea)"></span></span>餘額</div><div class="value num">${money(st.balance, { prefix: false })}</div></div>
      </div>
      ${
        st.dailyAverage !== undefined
          ? html`<div class="row wrap mt small" style="gap:4px 16px">
              <span>平均每日花費 <b class="num">${money(st.dailyAverage)}</b>（第 ${st.daysElapsed} 天）</span>
              ${st.daysLeft !== undefined ? html`<span>依目前速度，餘額約可再撐 ${st.daysLeft === 0 ? html`<b>不到 1</b>` : html`<b class="num">${st.daysLeft}</b>`} 天</span>` : ''}
            </div>`
          : ''
      }
    </div>
    ${
      st.lowBalance
        ? html`<div class="notice row">${icon('warning', 22)}<span class="grow">餘額已低於總繳交額的 ${Math.round(st.ratio * 100)}%（${money(st.threshold)}），要不要再收一輪？</span>
            <button class="btn sm warn" data-act="openCollect">再收一輪</button></div>`
        : ''
    }
    <div class="row wrap">
      <button class="btn tea" data-act="openCollect">${icon('coins', 20)} 記錄繳交</button>
      <button class="btn" data-act="newFundExpense">${icon('plus', 20)} 公基金支出</button>
    </div>
    <div>
      <div class="section-title"><h3>每人狀況</h3></div>
      <div class="card" style="overflow-x:auto">
        <table class="tbl"><thead><tr><th>成員</th><th>已繳</th><th>已消費</th><th>剩餘權益</th></tr></thead><tbody>
          ${st.rows.map(
            (r) => html`<tr><td><span class="row" style="gap:6px">${avatar(Q.member(r.memberId), 26)} ${Q.name(r.memberId)}</span></td>
              <td class="num">${money(r.contributed, { prefix: false })}</td><td class="num">${money(r.consumed, { prefix: false })}</td>
              <td class="num ${r.equity < 0 ? 'neg' : 'pos'}">${money(r.equity, { prefix: false, sign: true })}</td></tr>`,
          )}
        </tbody></table>
        <p class="tiny muted mt">剩餘權益＝已繳 − 已從公基金消費；負數代表用超過自己繳的錢。</p>
      </div>
    </div>
    ${
      contribs.length
        ? html`<div><div class="section-title"><h3>繳交紀錄</h3></div>
            <div class="card list" style="padding:4px 12px">${contribs.map(
              (c) => html`<div class="list-item">${avatar(Q.member(c.memberId), 30)}
                <div class="grow"><div class="b">${Q.name(c.memberId)} ${c.amount < 0 ? '退回' : '繳交'}</div><div class="tiny muted">${c.date}${c.note ? ' · ' + c.note : ''}</div></div>
                <span class="num ${c.amount < 0 ? 'neg' : ''}">${money(c.amount)}</span>
                <button class="icon-btn plain" aria-label="刪除繳交紀錄" data-act="delContribution" data-id="${c.id}">${icon('trash', 18)}</button></div>`,
            )}</div></div>`
        : ''
    }
    <div>
      <div class="section-title"><h3>公基金支出明細</h3></div>
      ${
        fundExps.length === 0
          ? emptyState('公基金還沒有支出。記帳時把付款人選成「公基金支付」就會出現在這裡。')
          : groupByDate(fundExps).map(
              (g) => html`<div class="date-group">
                <div class="row between"><span class="date-label">${dateLabel(g.date)}</span><span class="small muted num">${money(g.items.reduce((s, e) => s + e.amount, 0))}</span></div>
                <div class="card list" style="padding:4px 12px">${g.items.map((e) => {
                  const c = Q.category(e.categoryId);
                  return html`<div class="list-item" style="cursor:pointer" data-act="editExpense" data-id="${e.id}"><span>${c ? c.emoji : '📌'}</span>
                    <span class="grow ellipsis b">${e.title}</span><span class="num">${money(e.amount)}</span></div>`;
                })}</div></div>`,
            )
      }
    </div>
  </div>`;
}

ACT.newFundExpense = () => openExpense({ ledgerId: UI.route.id, fund: true });
ACT.delContribution = (d) => {
  if (!confirm('刪除這筆繳交紀錄？')) return SKIP;
  A.removeContribution(UI.route.id, d.id);
};
ACT.openCollect = () => openSheet({ type: 'collect', ledgerId: UI.route.id, mode: 'each', each: 0, custom: {}, date: todayStr(), note: '' });

SHEETS.collect = () => {
  const s = UI.sheet;
  const ledger = Q.ledger(s.ledgerId);
  const ids = ledger.memberIds.filter((id) => Q.member(id) && !Q.member(id).archived);
  return viewSheet({
    title: html`<span class="row" style="gap:8px">${fundAvatar(28)} 記錄公基金繳交</span>`,
    body: html`<div class="stack loose">
      ${segment('col_mode', s.mode, [
        { value: 'each', label: '每人繳一樣' },
        { value: 'custom', label: '各自金額' },
      ])}
      ${
        s.mode === 'each'
          ? html`<label class="field"><span>每人繳多少（共 ${ids.length} 人）</span>${numInput({ fid: 'col-each', act: 'col_each', value: s.each })}
              <span class="small muted" id="col-total">${s.each ? `合計 ${money(s.each * ids.length)}` : ''}</span></label>`
          : html`<div class="stack tight">${ids.map(
              (id) => html`<div class="row">${avatar(Q.member(id), 28)}<span class="grow">${Q.name(id)}</span>
                ${numInput({ fid: 'col-' + id, act: 'col_custom', value: s.custom[id], cls: 'sm', style: 'width:120px', extra: `data-id="${id}"` })}</div>`,
            )}<p class="tiny muted">輸入負數代表從公基金退錢給此人。</p></div>`
      }
      <div class="grid2">
        <label class="field"><span>日期</span><input class="input" type="date" data-change="col_date" value="${s.date}"></label>
        <label class="field"><span>備註</span><input class="input" data-fid="col-note" data-input="col_note" value="${s.note}" placeholder="例如：第二輪"></label>
      </div>
    </div>`,
    footer: html`<button class="btn primary block lg" data-act="col_save">記錄</button>`,
  });
};
ACT.col_mode = (d) => (UI.sheet.mode = d.v);
ACT.col_each = (v) => (UI.sheet.each = parseNum(v));
ACT.col_custom = (v, el) => {
  UI.sheet.custom[el.dataset.id] = parseNum(v);
  return SKIP;
};
ACT.col_date = (v) => (UI.sheet.date = v || todayStr());
ACT.col_note = (v) => {
  UI.sheet.note = v;
  return SKIP;
};
ACT.col_save = () => {
  const s = UI.sheet;
  const ledger = Q.ledger(s.ledgerId);
  const ids = ledger.memberIds.filter((id) => Q.member(id) && !Q.member(id).archived);
  const list = (s.mode === 'each' ? ids.map((id) => ({ memberId: id, amount: s.each })) : ids.map((id) => ({ memberId: id, amount: s.custom[id] || 0 })))
    .filter((c) => c.amount)
    .map((c) => ({ ...c, date: s.date, note: s.note.trim() || undefined }));
  if (!list.length) return toast('請輸入金額');
  A.addContributions(ledger.id, list);
  closeSheet();
  toast(`已記錄 ${list.length} 筆繳交，共 ${money(list.reduce((t, c) => t + c.amount, 0))}`);
};

/* ---------------- 結算 ---------------- */

function viewSettleTab(ledger) {
  const b = computeBalances(ledger, D.expenses, D.settlements);
  const transfers = minimalTransfers(b.nodes);
  const me = Q.me(ledger);
  const history = D.settlements.filter((s) => s.ledgerId === ledger.id).sort((a, x) => x.date.localeCompare(a.date));
  const p = (n) => money(n, { prefix: false });
  return html`<div class="stack loose">
    <div>
      <div class="section-title"><h3>每人淨額</h3></div>
      <div class="card list" style="padding:4px 12px">
        ${b.members.map(
          (m) => html`<div class="list-item">${avatar(Q.member(m.memberId), 34)}
            <div class="grow"><div class="b">${Q.name(m.memberId)}${m.memberId === me ? '（我）' : ''}</div>
              <div class="tiny muted">付出 ${p(m.paid)}${m.contributed ? ` ＋ 繳公基金 ${p(m.contributed)}` : ''} − 應負擔 ${p(m.share)}${m.settledOut ? ` ＋ 已還 ${p(m.settledOut)}` : ''}${m.settledIn ? ` − 已收 ${p(m.settledIn)}` : ''}</div></div>
            <div style="text-align:right">${moneyEl(m.net, { sign: true, tone: 'auto' })}<div class="tiny muted">${m.net > 0 ? '應收' : m.net < 0 ? '應付' : '結清'}</div></div>
          </div>`,
        )}
        ${
          b.fund
            ? html`<div class="list-item">${fundAvatar(34)}
                <div class="grow"><div class="b">${Q.nodeName(FUND_ID, ledger)}</div>
                  <div class="tiny muted">繳交 ${p(b.fund.contributed)} − 支出 ${p(b.fund.spent)}${b.fund.settledOut ? ` − 已退 ${p(b.fund.settledOut)}` : ''}${b.fund.settledIn ? ` ＋ 存回 ${p(b.fund.settledIn)}` : ''}</div></div>
                <div style="text-align:right"><span class="num">${money(b.fund.cash)}</span><div class="tiny muted">${b.fund.cash > 0 ? '剩餘待退還' : b.fund.cash < 0 ? '透支待補' : '已用完'}</div></div>
              </div>`
            : ''
        }
      </div>
    </div>
    <div>
      <div class="section-title"><h3>最少轉帳建議</h3><button class="btn sm" data-act="copySettle">${icon('copy', 16)} 複製結算文字</button></div>
      ${
        transfers.length === 0
          ? html`<div class="card">${emptyState('大家都結清了，沒有需要轉帳的款項 🎉')}</div>`
          : html`<div class="stack">${transfers.map(
              (t) => html`<div class="card row wrap" style="padding:12px">
                ${nodeAvatar(t.fromId, 30)}
                <div class="grow" style="min-width:140px">
                  <div class="row b" style="gap:6px;flex-wrap:wrap"><span>${Q.nodeName(t.fromId, ledger)}</span>${icon('arrowRight', 16)}<span>${Q.nodeName(t.toId, ledger)}</span></div>
                  ${moneyEl(t.amount, { cls: 'title-font' })}
                </div>
                ${nodeAvatar(t.toId, 30)}
                <button class="btn sm green" data-act="markPaid" data-from="${t.fromId}" data-to="${t.toId}" data-amount="${t.amount}">${icon('check', 16)} 標記已還</button>
              </div>`,
            )}</div>`
      }
    </div>
    <div>
      <div class="section-title"><h3>還款紀錄</h3><button class="btn sm" data-act="openManualSettle">${icon('plus', 16)} 手動新增</button></div>
      ${
        history.length === 0
          ? html`<p class="small muted">還沒有還款紀錄。可以按「標記已還」，或手動新增部分還款。</p>`
          : html`<div class="card list" style="padding:4px 12px">${history.map(
              (s) => html`<div class="list-item">${nodeAvatar(s.fromId, 26)}${icon('arrowRight', 14)}${nodeAvatar(s.toId, 26)}
                <div class="grow"><div class="small b">${Q.nodeName(s.fromId, ledger)} → ${Q.nodeName(s.toId, ledger)}</div><div class="tiny muted">${s.date}${s.note ? ' · ' + s.note : ''}</div></div>
                <span class="num">${money(s.amount)}</span>
                <button class="icon-btn plain" aria-label="刪除還款紀錄" data-act="delSettlement" data-id="${s.id}">${icon('trash', 18)}</button></div>`,
            )}</div>`
      }
    </div>
  </div>`;
}

ACT.markPaid = (d) => {
  const ledger = Q.ledger(UI.route.id);
  A.addSettlement({ ledgerId: ledger.id, fromId: d.from, toId: d.to, amount: Number(d.amount), date: todayStr() });
  toast(`已標記 ${Q.nodeName(d.from, ledger)} → ${Q.nodeName(d.to, ledger)} ${money(Number(d.amount))}`);
};
ACT.delSettlement = (d) => {
  if (!confirm('刪除這筆還款紀錄？')) return SKIP;
  A.deleteSettlement(d.id);
};
ACT.copySettle = () => {
  const ledger = Q.ledger(UI.route.id);
  const b = computeBalances(ledger, D.expenses, D.settlements);
  const total = Q.ledgerExpenses(ledger.id).reduce((s, e) => s + e.amount, 0);
  const text = settlementText(ledger, total, b.fund ? b.fund.spent : 0, minimalTransfers(b.nodes), Q.name);
  const fallback = () => prompt('請手動複製以下文字', text);
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => toast('已複製結算文字，可以貼到 LINE 了'), fallback);
  } else fallback();
  return SKIP;
};
ACT.openManualSettle = () => {
  const ledger = Q.ledger(UI.route.id);
  openSheet({ type: 'manualSettle', ledgerId: ledger.id, fromId: ledger.memberIds[0] || '', toId: ledger.memberIds[1] || '', amount: 0, date: todayStr(), note: '' });
};
SHEETS.manualSettle = () => {
  const s = UI.sheet;
  const ledger = Q.ledger(s.ledgerId);
  const nodes = [...ledger.memberIds, ...(ledger.fund ? [FUND_ID] : [])];
  const sel = (act, cur) => html`<select class="input" data-change="${act}">${nodes.map((id) => html`<option value="${id}" ${id === cur ? 'selected' : ''}>${Q.nodeName(id, ledger)}</option>`)}</select>`;
  return viewSheet({
    title: '新增還款紀錄',
    body: html`<div class="stack loose">
      <label class="field"><span>誰付錢</span>${sel('ms_from', s.fromId)}</label>
      <label class="field"><span>付給誰</span>${sel('ms_to', s.toId)}</label>
      <label class="field"><span>金額（可部分還款）</span>${numInput({ fid: 'ms-amount', act: 'ms_amount', value: s.amount })}</label>
      <div class="grid2">
        <label class="field"><span>日期</span><input class="input" type="date" data-change="ms_date" value="${s.date}"></label>
        <label class="field"><span>備註</span><input class="input" data-fid="ms-note" data-input="ms_note" value="${s.note}"></label>
      </div>
    </div>`,
    footer: html`<button class="btn primary block lg" data-act="ms_save">新增</button>`,
  });
};
ACT.ms_from = (v) => (UI.sheet.fromId = v);
ACT.ms_to = (v) => (UI.sheet.toId = v);
ACT.ms_amount = (v) => {
  UI.sheet.amount = parseNum(v);
  return SKIP;
};
ACT.ms_date = (v) => (UI.sheet.date = v || todayStr());
ACT.ms_note = (v) => {
  UI.sheet.note = v;
  return SKIP;
};
ACT.ms_save = () => {
  const s = UI.sheet;
  if (!s.fromId || !s.toId || s.fromId === s.toId) return toast('請選擇不同的付款與收款人');
  if (s.amount <= 0) return toast('請輸入金額');
  A.addSettlement({ ledgerId: s.ledgerId, fromId: s.fromId, toId: s.toId, amount: s.amount, date: s.date, note: s.note.trim() || undefined });
  closeSheet();
  toast('已新增還款紀錄');
};

/* =============================== 統計圖表（自繪 SVG） =============================== */

function categoryData(expenses, valueOf) {
  // 依分類「名稱」加總：群組裡別人的「餐飲」和我的「餐飲」算同一類
  const sums = new Map();
  let i = 0;
  for (const e of expenses) {
    const c = Q.category(e.categoryId);
    const key = c ? `${c.emoji} ${c.name}` : '❔ 未分類';
    if (!sums.has(key)) sums.set(key, { name: key, value: 0, color: c ? c.color || CHART_COLORS[i++ % CHART_COLORS.length] : '#7A7472' });
    sums.get(key).value += valueOf(e);
  }
  return [...sums.values()].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
}

function donutChart(data) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const R = 90;
  const r = 52;
  let angle = -Math.PI / 2;
  const pt = (rad, a) => `${(110 + rad * Math.cos(a)).toFixed(2)} ${(110 + rad * Math.sin(a)).toFixed(2)}`;
  const slices = data.map((d) => {
    const sweep = total ? (d.value / total) * Math.PI * 2 : 0;
    const a0 = angle;
    const a1 = angle + Math.min(sweep, Math.PI * 2 - 0.0001);
    angle += sweep;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const path = `M${pt(R, a0)} A${R} ${R} 0 ${large} 1 ${pt(R, a1)} L${pt(r, a1)} A${r} ${r} 0 ${large} 0 ${pt(r, a0)}Z`;
    return `<path d="${path}" fill="${esc(d.color)}" style="stroke:var(--ink)" stroke-width="3" stroke-linejoin="round"><title>${esc(d.name)} ${money(d.value)}</title></path>`;
  });
  return html`<div class="stack">
    <div class="donut-wrap"><svg viewBox="0 0 220 220" width="220" height="220" role="img" aria-label="分類占比圓餅圖">${raw(slices.join(''))}
      <text x="110" y="104" text-anchor="middle" font-size="12" font-weight="700" style="fill:var(--ink-2)">合計</text>
      <text x="110" y="126" text-anchor="middle" font-size="17" font-weight="900" style="fill:var(--ink)">${money(total)}</text></svg></div>
    <div class="stack tight">${data.map(
      (d) => html`<div class="row small"><span class="legend"><span class="dot" style="background:${d.color}"></span></span>
        <span class="grow b">${d.name}</span><span class="muted num">${total ? Math.round((d.value / total) * 100) : 0}%</span>
        <span class="num" style="min-width:86px;text-align:right">${money(d.value)}</span></div>`,
    )}</div>
  </div>`;
}

function niceMax(v) {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function dailyBarChart(days) {
  const W = 360;
  const H = 200;
  const L = 38;
  const B = 22;
  const T = 8;
  const max = niceMax(Math.max(...days.map((d) => d.amount)));
  const slot = (W - L - 6) / days.length;
  const bw = Math.min(36, slot * 0.7);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const fmt = (v) => (v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : v);
  const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - 4}" y1="${y(max * f)}" y2="${y(max * f)}" style="stroke:var(--grid-line)" stroke-width="1.5"/><text x="${L - 5}" y="${y(max * f) + 4}" text-anchor="end">${fmt(max * f)}</text>`);
  const step = Math.ceil(days.length / 6);
  const bars = days.map((d, i) => {
    const cx = L + slot * (i + 0.5);
    const h = H - B - y(d.amount);
    const label = i % step === 0 || i === days.length - 1 ? `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle">${d.label}</text>` : '';
    return `${d.amount > 0 ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y(d.amount).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3" style="fill:var(--primary);stroke:var(--ink)" stroke-width="2"><title>${d.label} ${money(d.amount)}</title></rect>` : ''}${label}`;
  });
  return raw(`<svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="每日支出長條圖">${grid.join('')}<line x1="${L}" x2="${W - 4}" y1="${H - B}" y2="${H - B}" style="stroke:var(--ink)" stroke-width="2.5"/>${bars.join('')}</svg>`);
}

function viewLedgerStats(ledger) {
  const exps = Q.ledgerExpenses(ledger.id);
  if (!exps.length) return emptyState('記幾筆帳之後，這裡就會出現圖表');
  const dates = exps.map((e) => e.date).sort();
  let start = ledger.startDate && ledger.startDate < dates[0] ? ledger.startDate : dates[0];
  const end = ledger.endDate && ledger.endDate > dates[dates.length - 1] ? ledger.endDate : dates[dates.length - 1];
  if (daysBetween(start, end) > 60) start = addDays(end, -60);
  const days = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push({ label: shortDate(d), amount: exps.filter((e) => e.date === d).reduce((s, e) => s + e.amount, 0) });

  const b = computeBalances(ledger, D.expenses, D.settlements);
  const rows = b.members.map((m) => ({ name: Q.name(m.memberId), paid: m.paid + m.contributed, share: m.share }));
  const max = Math.max(1, ...rows.map((r) => Math.max(r.paid, r.share)));

  return html`<div class="stack loose">
    <div class="card row statement-entry" data-act="openStatement" data-id="${ledger.id}" style="cursor:pointer">
      <span style="font-size:1.6rem">🧾</span>
      <div class="grow"><b>個人明細表</b><div class="tiny muted">選一個人、拉一段期間，列出他每筆負擔多少，可複製到 LINE 或下載 CSV</div></div>
      ${icon('right', 20)}
    </div>
    <div class="card"><h3 class="mb">分類占比</h3>${donutChart(categoryData(exps, (e) => e.amount))}</div>
    <div class="card"><h3 class="mb">每日支出</h3>${dailyBarChart(days)}</div>
    <div class="card"><h3 class="mb">實際付出 vs 應負擔</h3>
      <div class="legend mb"><span><span class="dot" style="background:var(--green)"></span>實際付出</span><span><span class="dot" style="background:var(--rose)"></span>應負擔</span></div>
      ${rows.map(
        (r) => html`<div class="hbar-row"><span class="small b ellipsis">${r.name}</span><div class="hbar-track">
          <div class="row" style="gap:6px"><div class="hbar" style="width:${(r.paid / max) * 80}%;background:var(--green)"></div><span class="hbar-label num">${money(r.paid, { prefix: false })}</span></div>
          <div class="row" style="gap:6px"><div class="hbar" style="width:${(r.share / max) * 80}%;background:var(--rose)"></div><span class="hbar-label num">${money(r.share, { prefix: false })}</span></div>
        </div></div>`,
      )}
      <p class="tiny muted">實際付出含繳給公基金的錢；綠色比玫瑰色長代表別人欠你。</p>
    </div>
  </div>`;
}

/* =========================== 個人明細表 =========================== */

/** 期間快選 → [起, 迄]（'' 代表不限） */
function statementRange(preset, l) {
  const t = todayStr();
  const ym = t.slice(0, 7);
  const monthEnd = (m) => `${m}-${String(daysInMonth(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1)).padStart(2, '0')}`;
  if (preset === 'month') return [`${ym}-01`, monthEnd(ym)];
  if (preset === 'lastMonth') {
    const p = shiftMonth(ym, -1);
    return [`${p}-01`, monthEnd(p)];
  }
  if (preset === 'week') return [addDays(t, -6), t];
  if (preset === 'trip') return [l.startDate || '', l.endDate || ''];
  return ['', ''];
}

function statementData(l, pid, from, to) {
  const inRange = (d) => (!from || d >= from) && (!to || d <= to);
  const rows = Q.ledgerExpenses(l.id)
    .filter((e) => inRange(e.date))
    .map((e) => {
      const share = (e.shares.find((s) => s.memberId === pid) || {}).amount || 0;
      const paid = e.paidBy.kind === 'members' ? e.paidBy.payers.filter((p) => p.memberId === pid).reduce((s, p) => s + p.amount, 0) : 0;
      return { e, share, paid };
    })
    .filter((r) => r.share || r.paid)
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || (a.e.createdAt || '').localeCompare(b.e.createdAt || ''));
  const label = (id) => (id === FUND_ID ? '公基金' : Q.name(id));
  const others = [];
  for (const s of D.settlements) {
    if (s.ledgerId !== l.id || !inRange(s.date)) continue;
    if (s.fromId === pid) others.push({ date: s.date, text: `還給 ${label(s.toId)}`, amount: s.amount });
    else if (s.toId === pid) others.push({ date: s.date, text: `收到 ${label(s.fromId)} 還款`, amount: -s.amount });
  }
  for (const c of l.fund ? l.fund.contributions : []) if (c.memberId === pid && inRange(c.date || '')) others.push({ date: c.date, text: '繳交公基金', amount: c.amount });
  others.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const share = rows.reduce((s, r) => s + r.share, 0);
  const paid = rows.reduce((s, r) => s + r.paid, 0);
  return { rows, others, share, paid };
}

function statementPeriodText(from, to) {
  if (!from && !to) return '全部期間';
  return `${from ? from.replace(/-/g, '/') : '最早'} ～ ${to ? to.replace(/-/g, '/') : '最新'}`;
}

ACT.openStatement = (d) => {
  const l = Q.ledger((d && d.id) || UI.route.id);
  if (!l) return;
  const preset = l.type === 'trip' && l.startDate && l.endDate ? 'trip' : 'all';
  const [from, to] = statementRange(preset, l);
  const me = Q.me(l);
  const people = computeBalances(l, D.expenses, D.settlements).members.map((m) => m.memberId);
  openSheet({ type: 'statement', ledgerId: l.id, memberId: people.includes(me) ? me : people[0], preset, from, to });
};

SHEETS.statement = () => {
  const s = UI.sheet;
  const l = Q.ledger(s.ledgerId);
  if (!l) return '';
  const people = computeBalances(l, D.expenses, D.settlements).members.map((m) => m.memberId);
  const pid = s.memberId;
  const data = statementData(l, pid, s.from, s.to);
  const diff = data.paid - data.share;
  const presets = [
    ['all', '全部'],
    ...(l.type === 'trip' && (l.startDate || l.endDate) ? [['trip', '旅行期間']] : []),
    ['month', '本月'],
    ['lastMonth', '上個月'],
    ['week', '近 7 天'],
  ];
  const body = html`<div class="stack loose">
    <div class="field"><span>要看誰的明細</span>
      <div class="chips">${people.map(
        (id) => html`<button class="chip ${id === pid ? 'on' : ''}" data-act="stm_person" data-id="${id}">${avatar(Q.member(id), 26)} ${Q.name(id)}</button>`,
      )}</div>
    </div>
    <div class="field"><span>期間</span>
      <div class="chips">${presets.map(([v, label]) => html`<button class="chip text ${s.preset === v ? 'on' : ''}" data-act="stm_preset" data-v="${v}">${label}</button>`)}
        <span class="chip text ${s.preset === 'custom' ? 'on' : ''}" style="cursor:default">自訂</span></div>
      <div class="date-range">
        <label class="date-box"><span class="tiny muted">從</span><input class="input" type="date" data-change="stm_from" value="${s.from}" max="${s.to || ''}" aria-label="開始日期"></label>
        <span class="date-arrow" aria-hidden="true">${icon('right', 20)}</span>
        <label class="date-box"><span class="tiny muted">到</span><input class="input" type="date" data-change="stm_to" value="${s.to}" min="${s.from || ''}" aria-label="結束日期"></label>
      </div>
      <span class="tiny muted">直接改日期就是自訂期間；日期留空代表不限。</span>
    </div>

    <div class="card flat tint stack tight">
      <div class="row">${avatar(Q.member(pid), 36)}<div class="grow"><b>${Q.name(pid)}</b><div class="tiny muted">${l.name} · ${statementPeriodText(s.from, s.to)} · ${data.rows.length} 筆</div></div></div>
      <div class="stat-grid stmt-stats">
        <div class="stat"><div class="label">應負擔</div><div class="value num">${money(data.share, { prefix: false })}</div></div>
        <div class="stat"><div class="label">實際付出</div><div class="value num">${money(data.paid, { prefix: false })}</div></div>
        <div class="stat"><div class="label">${diff >= 0 ? '先墊了' : '少付了'}</div><div class="value num ${diff > 0 ? 'pos' : diff < 0 ? 'neg' : ''}">${money(Math.abs(diff), { prefix: false })}</div></div>
      </div>
      <p class="tiny muted">只計算這段期間的帳目，不含還款與公基金繳交；要結清請看「結算」。</p>
    </div>

    ${
      data.rows.length
        ? html`<div class="card list" style="padding:4px 10px">${data.rows.map(({ e, share, paid }) => {
            const c = Q.category(e.categoryId);
            return html`<div class="list-item" style="gap:10px">
              <span class="emoji-badge" style="background:${c ? c.color : 'var(--tea)'};width:36px;height:36px">${c ? c.emoji : '📌'}</span>
              <div class="grow" style="min-width:0"><div class="b ellipsis">${e.title}</div>
                <div class="tiny muted">${shortDate(e.date)} · 總額 ${money(e.amount, { prefix: false })}${e.paidBy.kind === 'fund' ? ' · 公基金付' : ''}</div></div>
              <div style="text-align:right"><div class="num b">${money(share)}</div>${paid ? html`<div class="tiny pos num">付了 ${money(paid, { prefix: false })}</div>` : ''}</div>
            </div>`;
          })}</div>`
        : emptyState('這段期間沒有跟他有關的帳目', '', 'notebook')
    }
    ${
      data.others.length
        ? html`<div><h3 class="mb">還款與公基金（同期間）</h3><div class="card list" style="padding:4px 10px">${data.others.map(
            (o) => html`<div class="list-item"><span class="grow">${o.text}<div class="tiny muted">${o.date ? shortDate(o.date) : ''}</div></span><span class="num ${o.amount < 0 ? 'pos' : ''}">${money(Math.abs(o.amount))}</span></div>`,
          )}</div></div>`
        : ''
    }
  </div>`;
  const off = data.rows.length ? '' : 'disabled';
  const footer = html`<div class="stack tight">
    <button class="btn primary block" data-act="stm_image" ${off}>🖼️ 存成圖片</button>
    <div class="row">
      <button class="btn grow sm" data-act="stm_copy" ${off}>${icon('copy', 16)} 複製明細</button>
      <button class="btn grow sm" data-act="stm_csv" ${off}>${icon('download', 16)} 下載 CSV</button>
    </div>
  </div>`;
  return viewSheet({ title: '個人明細表', body, footer, key: 'statement' });
};

ACT.stm_person = (d) => (UI.sheet.memberId = d.id);
ACT.stm_preset = (d) => {
  const [from, to] = statementRange(d.v, Q.ledger(UI.sheet.ledgerId));
  Object.assign(UI.sheet, { preset: d.v, from, to });
};
ACT.stm_from = (v) => {
  const s = UI.sheet;
  Object.assign(s, { preset: 'custom', from: v || '' });
  if (s.from && s.to && s.to < s.from) s.to = s.from;
};
ACT.stm_to = (v) => {
  const s = UI.sheet;
  Object.assign(s, { preset: 'custom', to: v || '' });
  if (s.from && s.to && s.to < s.from) s.from = s.to;
};

function statementText(l, pid, from, to, data) {
  const diff = data.paid - data.share;
  const lines = [`【${l.name}】${Q.name(pid)} 的支出明細`, `期間：${statementPeriodText(from, to)}（${data.rows.length} 筆）`, ''];
  for (const { e, share, paid } of data.rows) lines.push(`${e.date.slice(5).replace('-', '/')} ${e.title}　負擔 ${money(share)}${paid ? `（付了 ${money(paid)}）` : ''}`);
  lines.push('', `應負擔：${money(data.share)}`, `實際付出：${money(data.paid)}`, diff >= 0 ? `先墊了：${money(diff)}` : `少付了：${money(-diff)}`);
  if (data.others.length) {
    lines.push('', '還款與公基金：');
    for (const o of data.others) lines.push(`${o.date ? o.date.slice(5).replace('-', '/') + ' ' : ''}${o.text} ${money(Math.abs(o.amount))}`);
  }
  lines.push('', '（不含其他期間的帳目與還款；最後要給誰多少，請看群組的「結算」）');
  return lines.join('\n');
}
/* ---------- 明細存成圖片（用 canvas 畫，不需外部程式庫） ---------- */
function statementCanvas(l, pid, from, to, data) {
  const W = 540;
  const S = 2; // 輸出 1080px 寬，手機看得清楚
  const P = 24;
  const C = { paper: '#FFFCF6', ink: '#3E3A39', ink2: '#7A7472', white: '#FFFFFF', tint: '#D3E3EB', green: '#5D7A57', rose: '#A4625B', dash: '#D9D2C8', tea: '#F3EBE0' };
  const FONT = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
  const ROW = 58;
  const OROW = 40;
  const rowsH = data.rows.length * ROW + 16;
  const othersH = data.others.length ? 44 + data.others.length * OROW + 16 : 0;
  const H = 130 + 118 + 20 + rowsH + (othersH ? othersH + 20 : 0) + 70;
  const cv = document.createElement('canvas');
  cv.width = W * S;
  cv.height = H * S;
  const g = cv.getContext('2d');
  g.scale(S, S);
  const font = (size, weight) => (g.font = `${weight || 500} ${size}px ${FONT}`);
  const rr = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  const box = (x, y, w, h, r, fill, shadow) => {
    if (shadow) {
      g.fillStyle = C.ink;
      rr(x + 4, y + 4, w, h, r);
      g.fill();
    }
    g.fillStyle = fill;
    rr(x, y, w, h, r);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = C.ink;
    g.stroke();
  };
  const fit = (text, maxW) => {
    if (g.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  };
  const txt = (text, x, y, opt) => {
    opt = opt || {};
    font(opt.size || 16, opt.weight);
    g.fillStyle = opt.color || C.ink;
    g.textAlign = opt.align || 'left';
    g.textBaseline = 'alphabetic';
    g.fillText(opt.max ? fit(String(text), opt.max) : String(text), x, y);
  };

  g.fillStyle = C.paper;
  g.fillRect(0, 0, W, H);

  // 標題
  txt('🧾 支出明細', P, 46, { size: 15, weight: 700, color: C.ink2 });
  txt(`${Q.name(pid)}`, P, 84, { size: 30, weight: 900, max: W - P * 2 });
  txt(`${l.name} · ${statementPeriodText(from, to)} · ${data.rows.length} 筆`, P, 112, { size: 14, color: C.ink2, max: W - P * 2 });

  // 合計
  let y = 130;
  box(P, y, W - P * 2, 104, 18, C.tint, true);
  const diff = data.paid - data.share;
  const cells = [
    ['應負擔', money(data.share), C.ink],
    ['實際付出', money(data.paid), C.ink],
    [diff >= 0 ? '先墊了' : '少付了', money(Math.abs(diff)), diff > 0 ? C.green : diff < 0 ? C.rose : C.ink],
  ];
  const cw = (W - P * 2 - 16 * 2 - 10 * 2) / 3;
  cells.forEach(([label, value, color], i) => {
    const x = P + 16 + i * (cw + 10);
    box(x, y + 16, cw, 72, 12, C.white, false);
    txt(label, x + 10, y + 40, { size: 12, weight: 700, color: C.ink2 });
    txt(value, x + 10, y + 72, { size: 19, weight: 900, color, max: cw - 18 });
  });

  // 逐筆
  y += 104 + 4 + 20;
  box(P, y, W - P * 2, rowsH, 18, C.white, true);
  let ry = y + 8;
  data.rows.forEach(({ e, share, paid }, i) => {
    const c = Q.category(e.categoryId);
    if (i > 0) {
      g.strokeStyle = C.dash;
      g.lineWidth = 2;
      g.setLineDash([6, 5]);
      g.beginPath();
      g.moveTo(P + 14, ry);
      g.lineTo(W - P - 14, ry);
      g.stroke();
      g.setLineDash([]);
    }
    g.fillStyle = c ? c.color : C.tea;
    rr(P + 14, ry + 10, 38, 38, 11);
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = C.ink;
    g.stroke();
    txt(c ? c.emoji : '📌', P + 33, ry + 36, { size: 19, align: 'center' });
    const right = W - P - 16;
    txt(money(share), right, ry + 30, { size: 17, weight: 900, align: 'right' });
    if (paid) txt(`付了 ${money(paid, { prefix: false })}`, right, ry + 48, { size: 12, weight: 700, color: C.green, align: 'right' });
    txt(e.title, P + 64, ry + 28, { size: 16, weight: 700, max: W - P * 2 - 64 - 130 });
    txt(`${shortDate(e.date)} · 總額 ${money(e.amount, { prefix: false })}${e.paidBy.kind === 'fund' ? ' · 公基金付' : ''}`, P + 64, ry + 47, { size: 12, color: C.ink2, max: W - P * 2 - 64 - 110 });
    ry += ROW;
  });

  // 還款與公基金
  y += rowsH + 4 + 20;
  if (othersH) {
    txt('還款與公基金（同期間）', P, y + 24, { size: 15, weight: 800 });
    box(P, y + 36, W - P * 2, othersH - 36, 16, C.white, true);
    let oy = y + 44;
    for (const o of data.others) {
      txt(`${o.date ? shortDate(o.date) + '　' : ''}${o.text}`, P + 16, oy + 26, { size: 14, max: W - P * 2 - 140 });
      txt(money(Math.abs(o.amount)), W - P - 16, oy + 26, { size: 15, weight: 800, align: 'right', color: o.amount < 0 ? C.green : C.ink });
      oy += OROW;
    }
    y += othersH + 4 + 20;
  }

  // 頁尾
  txt('只計算這段期間的帳目；最後要給誰多少，請看群組的「結算」', W / 2, H - 40, { size: 11, color: C.ink2, align: 'center', max: W - P * 2 });
  txt(`一起記 · ${todayStr().replace(/-/g, '/')} 產生`, W / 2, H - 20, { size: 11, weight: 700, color: C.ink2, align: 'center' });
  return cv;
}

function dataUrlToFile(dataUrl, name) {
  const bin = atob(dataUrl.split(',')[1]);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return new File([buf], name, { type: 'image/png' });
}

ACT.stm_image = () => {
  const s = UI.sheet;
  const l = Q.ledger(s.ledgerId);
  const make = () => {
    const cv = statementCanvas(l, s.memberId, s.from, s.to, statementData(l, s.memberId, s.from, s.to));
    const period = s.from || s.to ? `_${s.from || '最早'}_${s.to || '最新'}` : '';
    const fileName = `${l.name}_${Q.name(s.memberId)}_明細${period}.png`.replace(/[\\/:*?"<>|]/g, '_');
    openSheet({ type: 'stmImage', back: s, dataUrl: cv.toDataURL('image/png'), fileName });
    render();
  };
  // 等字體載好再畫，中文字才不會變成系統預設字
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(make, make);
  else make();
  return SKIP;
};

SHEETS.stmImage = () => {
  const s = UI.sheet;
  const canShare = !!(navigator.canShare && navigator.share);
  const body = html`<div class="stack">
    <p class="small muted center">📱 iPhone／Android：<b>長按圖片</b>就能「儲存到相簿」，或按下面的按鈕。</p>
    <img src="${s.dataUrl}" alt="支出明細圖片" style="width:100%;height:auto;border:var(--line-thin);border-radius:14px;display:block">
  </div>`;
  const footer = html`<div class="row">
    ${canShare ? html`<button class="btn grow" data-act="stm_imgDownload">${icon('download', 18)} 下載</button>` : ''}
    <button class="btn primary grow" data-act="${canShare ? 'stm_imgShare' : 'stm_imgDownload'}">${icon(canShare ? 'share' : 'download', 18)} ${canShare ? '儲存／分享圖片' : '下載圖片'}</button>
  </div>`;
  return viewSheet({ title: '存成圖片', body, footer, key: 'stmImage' });
};
ACT.stm_imgShare = () => {
  const s = UI.sheet;
  const file = dataUrlToFile(s.dataUrl, s.fileName);
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: s.fileName.replace(/\.png$/, '') }).catch((e) => {
      if (e && e.name !== 'AbortError') ACT.stm_imgDownload();
    });
  } else ACT.stm_imgDownload();
  return SKIP;
};
ACT.stm_imgDownload = () => {
  const s = UI.sheet;
  const a = document.createElement('a');
  a.href = s.dataUrl;
  a.download = s.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('已下載圖片');
  return SKIP;
};

ACT.stm_copy = () => {
  const s = UI.sheet;
  const l = Q.ledger(s.ledgerId);
  const text = statementText(l, s.memberId, s.from, s.to, statementData(l, s.memberId, s.from, s.to));
  const fallback = () => prompt('請手動複製以下文字', text);
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => toast('已複製明細，可以貼到 LINE 了'), fallback);
  else fallback();
  return SKIP;
};
ACT.stm_csv = () => {
  const s = UI.sheet;
  const l = Q.ledger(s.ledgerId);
  const data = statementData(l, s.memberId, s.from, s.to);
  const head = ['日期', '名稱', '分類', '帳目總額', '應負擔', '實際付出', '付款方式', '備註'];
  const rows = data.rows.map(({ e, share, paid }) => {
    const c = Q.category(e.categoryId);
    return [e.date, e.title, c ? c.name : '', e.amount, share, paid, e.paidBy.kind === 'fund' ? '公基金' : e.paidBy.payers.map((p) => Q.name(p.memberId)).join(' / '), e.note || ''];
  });
  rows.push([], ['合計', '', '', '', data.share, data.paid, '', `${data.paid - data.share >= 0 ? '先墊了' : '少付了'} ${Math.abs(data.paid - data.share)}`]);
  if (data.others.length) {
    rows.push([], ['還款與公基金']);
    data.others.forEach((o) => rows.push([o.date || '', o.text, '', Math.abs(o.amount)]));
  }
  const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  const period = s.from || s.to ? `_${s.from || '最早'}_${s.to || '最新'}` : '';
  downloadText(`${l.name}_${Q.name(s.memberId)}_明細${period}.csv`, csv, 'text/csv');
  return SKIP;
};

/* =============================== 成員 =============================== */

function viewMembersPage() {
  const me = Q.me();
  const visible = Q.visibleMembers();
  const active = visible.filter((m) => !m.archived);
  const archived = visible.filter((m) => m.archived);
  return html`
    <div class="page-head">
      <button class="icon-btn" aria-label="返回群組" data-act="go" data-route="ledgers">${icon('back', 20)}</button>
      <h1>成員名單</h1>
    </div>
    <div class="card stack">
      <p class="small muted">常一起分帳的人存在這裡，建立群組時一點就能加入。朋友不用有帳號也可以先加。</p>
      <div class="row">
        <input class="input grow" data-fid="mp-name" data-input="mp_name" data-enter="mp_add" maxlength="20" placeholder="輸入名字，例如：小明" value="${UI.newMemberName || ''}">
        <button class="btn primary" data-act="mp_add">${icon('userPlus', 20)} 新增</button>
      </div>
    </div>
    <div class="section-title"><h2>名單（${active.length}）</h2></div>
    ${
      active.length === 0
        ? emptyState('還沒有成員，先把常一起分帳的朋友加進來吧！', '', 'notebook')
        : html`<div class="card list">${active.map(
            (m) => html`<div class="list-item">${avatar(m, 40)}
              <div class="grow b">${m.name} ${m.id === me ? html`<span class="chip text tiny" style="min-height:0;padding:0 8px">我</span>` : m.uid ? html`<span class="tiny pos">✓ 已用 Google 加入</span>` : ''}</div>
              <button class="icon-btn" aria-label="編輯 ${m.name}" data-act="mp_edit" data-id="${m.id}">${icon('pencil', 20)}</button>
            </div>`,
          )}</div>`
    }
    ${
      archived.length
        ? html`<div class="mt"><button class="btn ghost sm" data-act="mp_toggleArchived">${icon('archive', 18)} 已封存成員（${archived.length}）</button>
            ${
              UI.showArchivedMembers
                ? html`<div class="card list mt expand">${archived.map(
                    (m) => html`<div class="list-item">${avatar(m, 36)}<span class="grow muted b">${m.name}</span>
                      <button class="btn sm" data-act="mp_restore" data-id="${m.id}">${icon('undo', 16)} 恢復</button></div>`,
                  )}</div>`
                : ''
            }</div>`
        : ''
    }
    <div class="section-title"><h2>常用成員組合</h2>
      <button class="btn sm" data-act="openPreset" ${active.length ? '' : 'disabled'}>${icon('users', 18)} 新增組合</button></div>
    ${
      D.presets.length === 0
        ? html`<p class="muted small">把常一起記帳的人存成一組（例如「室友三人」），建帳本或選人時一鍵帶入。</p>`
        : html`<div class="stack">${D.presets.map(
            (p) => html`<div class="card row clickable" data-act="openPreset" data-id="${p.id}">
              <div class="grow"><div class="b">${p.name}</div><div class="small muted">${p.memberIds.map(Q.name).join('、')}</div></div>
              ${avatarStack(p.memberIds.map(Q.member).filter(Boolean))}</div>`,
          )}</div>`
    }`;
}

ACT.mp_name = (v) => {
  UI.newMemberName = v;
  return SKIP;
};
ACT.mp_add = () => {
  const n = (UI.newMemberName || '').trim();
  if (!n) return SKIP;
  if (Q.visibleMembers().some((m) => m.name === n && !m.archived)) return toast(`已經有「${n}」了`);
  A.addMember(n);
  UI.newMemberName = '';
};
ACT.mp_setMe = (d) => A.updateSettings({ meId: d.id });
ACT.mp_toggleArchived = () => (UI.showArchivedMembers = !UI.showArchivedMembers);
ACT.mp_restore = (d) => A.updateMember(d.id, { archived: false });
ACT.mp_edit = (d) => openSheet({ type: 'memberEdit', id: d.id, draft: { ...Q.member(d.id) } });

const MEMBER_EMOJIS = ['', '🐱', '🐶', '🐻', '🐰', '🦊', '🐼', '🐸', '🐧', '🦄', '🌸', '🍀', '⭐', '🍙', '☕', '🎸'];

SHEETS.memberEdit = () => {
  const s = UI.sheet;
  const d = s.draft;
  const used = Q.isMemberUsed(s.id);
  return viewSheet({
    title: '編輯成員',
    body: html`<div class="stack loose">
      <div class="row" style="justify-content:center">${avatar(d, 72)}</div>
      <label class="field"><span>名字</span><input class="input" data-fid="me-name" data-input="me_name" maxlength="20" value="${d.name}"></label>
      <div class="field"><span>顏色</span><div class="chips">${MEMBER_COLORS.map(
        (c) => html`<button type="button" class="avatar color-pick ${d.color === c ? 'on' : ''}" aria-label="顏色 ${c}" data-act="me_color" data-v="${c}" style="width:36px;height:36px;background:${c}"></button>`,
      )}</div></div>
      <div class="field"><span>頭像 emoji（不選就顯示名字第一個字）</span><div class="chips">${MEMBER_EMOJIS.map(
        (e) => html`<button type="button" class="chip text ${(d.emoji || '') === e ? 'on' : ''}" data-act="me_emoji" data-v="${e}">${e || '字'}</button>`,
      )}</div></div>
      ${
        s.id === D.settings.meId
          ? html`<p class="small muted">這是你自己（綁定你的 Google 帳號），改名字後群組裡的朋友也會看到新名字。</p>`
          : html`<div class="row wrap">
              <button class="btn" data-act="me_archive">${icon('archive', 18)} 封存</button>
              ${used ? '' : html`<button class="btn rose" data-act="me_delete">${icon('trash', 18)} 刪除</button>`}
            </div>
            ${used ? html`<p class="small muted">這位成員已有帳目紀錄，只能封存不能刪除。</p>` : ''}
            ${d.uid ? html`<p class="small muted">這位朋友已經用 Google 帳號加入群組，名字和頭像改了大家都會看到。</p>` : ''}`
      }
    </div>`,
    footer: html`<button class="btn primary block lg" data-act="me_save">儲存</button>`,
  });
};
ACT.me_name = (v) => {
  UI.sheet.draft.name = v;
  return SKIP;
};
ACT.me_color = (d) => (UI.sheet.draft.color = d.v);
ACT.me_emoji = (d) => (UI.sheet.draft.emoji = d.v || undefined);
ACT.me_save = () => {
  const d = UI.sheet.draft;
  if (!d.name.trim()) return toast('名字不能空白');
  A.updateMember(UI.sheet.id, { name: d.name.trim(), emoji: d.emoji || undefined, color: d.color });
  closeSheet();
};
ACT.me_archive = () => {
  const m = Q.member(UI.sheet.id);
  A.updateMember(m.id, { archived: true });
  closeSheet();
  toast(`已封存「${m.name}」，歷史帳目會保留`);
};
ACT.me_delete = () => {
  const m = Q.member(UI.sheet.id);
  if (!confirm(`確定刪除「${m.name}」？`)) return SKIP;
  A.deleteMember(m.id);
  closeSheet();
};

ACT.openPreset = (d) => {
  const p = d && d.id ? D.presets.find((x) => x.id === d.id) : null;
  openSheet({ type: 'preset', id: p ? p.id : null, draft: p ? { name: p.name, memberIds: [...p.memberIds] } : { name: '', memberIds: [] } });
};
SHEETS.preset = () => {
  const s = UI.sheet;
  const list = Q.visibleMembers().filter((m) => !m.archived || s.draft.memberIds.includes(m.id));
  return viewSheet({
    title: s.id ? '編輯組合' : '新增組合',
    body: html`<div class="stack loose">
      <label class="field"><span>組合名稱</span><input class="input" data-fid="ps-name" data-input="ps_name" placeholder="例如：室友三人" value="${s.draft.name}"></label>
      <div class="field"><span>成員</span>${memberChips('ps_toggle', list, s.draft.memberIds)}</div>
    </div>`,
    footer: html`<div class="row">${s.id ? html`<button class="btn rose" aria-label="刪除組合" data-act="ps_delete">${icon('trash', 18)}</button>` : ''}
      <button class="btn primary grow lg" data-act="ps_save">儲存</button></div>`,
  });
};
ACT.ps_name = (v) => {
  UI.sheet.draft.name = v;
  return SKIP;
};
ACT.ps_toggle = (d) => {
  const ids = UI.sheet.draft.memberIds;
  UI.sheet.draft.memberIds = ids.includes(d.id) ? ids.filter((x) => x !== d.id) : [...ids, d.id];
};
ACT.ps_save = () => {
  const s = UI.sheet;
  if (!s.draft.name.trim()) return toast('請輸入組合名稱');
  if (!s.draft.memberIds.length) return toast('請至少選一位成員');
  A.savePreset({ id: s.id || undefined, name: s.draft.name.trim(), memberIds: s.draft.memberIds });
  closeSheet();
};
ACT.ps_delete = () => {
  A.deletePreset(UI.sheet.id);
  closeSheet();
};
