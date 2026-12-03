/* =====================================================================
 * 一起記 — 路由、版面外框、啟動
 * ===================================================================== */
'use strict';

/* ---------------- 路由（#/ledgers、#/ledger/:id/:tab、#/stats、#/members、#/settings） ---------------- */

function parseHash(hash) {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (p[0] === 'ledger' && p[1]) {
    return { name: 'ledger', id: decodeURIComponent(p[1]), tab: ['list', 'fund', 'settle', 'stats'].includes(p[2]) ? p[2] : 'list' };
  }
  if (['stats', 'members', 'settings', 'help'].includes(p[0])) return { name: p[0] };
  return { name: 'ledgers' };
}

function go(route) {
  const h = route.name === 'ledger' ? `#/ledger/${encodeURIComponent(route.id)}/${route.tab || 'list'}` : `#/${route.name}`;
  if (location.hash !== h) location.hash = h;
  else onRoute();
}

function onRoute() {
  checkShareHash(); // #/s/… 是朋友的分享連結
  const prev = UI.route;
  UI.route = parseHash(location.hash);
  if (prev.name !== UI.route.name || prev.id !== UI.route.id) {
    UI.filters = null;
    UI.showFilters = false;
    window.scrollTo(0, 0);
  }
  UI.swipeOpen = null;
  render();
}
window.addEventListener('hashchange', onRoute);

ACT.go = (d) => {
  closeSheet();
  go(d.id ? { name: d.route, id: d.id, tab: d.tab } : { name: d.route });
};

/* ---------------- 外框 ---------------- */

const NAV = [
  { name: 'ledgers', label: '帳本', icon: 'notebook' },
  { name: 'stats', label: '統計', icon: 'chart' },
  { name: 'members', label: '成員', icon: 'users' },
  { name: 'settings', label: '設定', icon: 'gear' },
  { name: 'help', label: '說明', icon: 'help' },
];

function navButtons() {
  const active = UI.route.name === 'ledger' ? 'ledgers' : UI.route.name;
  return NAV.map(
    (n) => html`<button class="nav-btn ${active === n.name ? 'active' : ''}" data-act="go" data-route="${n.name}" ${active === n.name ? raw('aria-current="page"') : ''}>${icon(n.icon, 26)}<span>${n.label}</span></button>`,
  );
}

function viewPage() {
  switch (UI.route.name) {
    case 'ledger':
      return viewLedgerPage(UI.route.id, UI.route.tab);
    case 'members':
      return viewMembersPage();
    case 'settings':
      return viewSettingsPage();
    case 'stats':
      return viewGlobalStats();
    case 'help':
      return viewHelpPage();
    default:
      return viewLedgersPage();
  }
}

function viewApp() {
  const r = UI.route;
  const showFab = r.name === 'ledgers' || (r.name === 'ledger' && r.tab !== 'stats' && Q.ledger(r.id));
  const sheet = UI.sheet && SHEETS[UI.sheet.type] ? SHEETS[UI.sheet.type]() : '';
  return html`<div class="app">
    <aside class="sidebar">
      <div class="brand"><img src="icon.svg" width="40" height="40" alt=""><h1 style="font-size:1.5rem">一起記</h1></div>
      ${navButtons()}
    </aside>
    <main class="main">${viewPage()}</main>
    ${showFab ? html`<button class="fab" data-act="fab" aria-label="新增帳目">${icon('plus', 32)}</button>` : ''}
    <nav class="bottom-nav">${navButtons()}</nav>
    ${sheet}
    ${viewToasts()}
  </div>`;
}

ACT.fab = () => {
  if (UI.route.name === 'ledger') return openExpense({ ledgerId: UI.route.id });
  const active = D.ledgers.filter((l) => !l.archived);
  if (!active.length) {
    toast('請先建立一個帳本');
    return SKIP;
  }
  openExpense({ ledgerId: active[active.length - 1].id });
};

/* ---------------- 啟動 ---------------- */

function boot() {
  rootView = viewApp;
  checkShareHash();
  UI.route = parseHash(location.hash);
  render();

  const created = A.runDueRecurring();
  if (created.length) toast(`已自動建立 ${created.length} 筆週期性帳目：${[...new Set(created.map((e) => e.title))].join('、')}`, { ms: 5000 });

  const last = D.settings.lastBackupReminderAt;
  const due = !last || (Date.now() - Date.parse(last)) / 86400000 >= BACKUP_REMINDER_DAYS;
  if (due) {
    setTimeout(() => toast('資料只存在這台裝置的瀏覽器，建議定期匯出備份', { actionLabel: '去備份', onAction: () => go({ name: 'settings' }), ms: 7000 }), last ? 500 : 1500);
    A.updateSettings({ lastBackupReminderAt: nowISO() });
  }

  // PWA：在 http(s) 網址上註冊 service worker（直接開啟檔案時不支援，會自動略過）
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && location.hostname !== 'localhost') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker 註冊失敗', e));
  }
}

boot();
