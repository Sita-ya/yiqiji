/* =====================================================================
 * 一起記 — 路由、版面外框、啟動
 * ===================================================================== */
'use strict';

/* ---------------- 路由 ----------------
 * #/home（記帳）、#/ledgers（群組）、#/ledger/:id/:tab、#/stats、#/settings、#/help、#/members、#/join/:邀請碼
 */

function parseHash(hash) {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (p[0] === 'ledger' && p[1]) {
    return { name: 'ledger', id: decodeURIComponent(p[1]), tab: ['list', 'fund', 'settle', 'stats'].includes(p[2]) ? p[2] : 'list' };
  }
  if (p[0] === 'join' && p[1]) return { name: 'join', code: p[1] };
  if (['ledgers', 'stats', 'members', 'settings', 'help'].includes(p[0])) return { name: p[0] };
  return { name: 'home' };
}

function go(route) {
  const h = route.name === 'ledger' ? `#/ledger/${encodeURIComponent(route.id)}/${route.tab || 'list'}` : `#/${route.name}`;
  if (location.hash !== h) location.hash = h;
  else onRoute();
}

function onRoute() {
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
  { name: 'home', label: '記帳', icon: 'wallet' },
  { name: 'ledgers', label: '群組', icon: 'users' },
  { name: 'stats', label: '統計', icon: 'chart' },
  { name: 'settings', label: '設定', icon: 'gear' },
  { name: 'help', label: '說明', icon: 'help' },
];

function navButtons() {
  const r = UI.route.name;
  const active = r === 'ledger' || r === 'members' || r === 'join' ? 'ledgers' : r;
  const invites = typeof CLOUD !== 'undefined' ? CLOUD.invites.filter((i) => !Q.ledger(i.gid)).length : 0;
  return NAV.map(
    (n) => html`<button class="nav-btn ${active === n.name ? 'active' : ''}" data-act="go" data-route="${n.name}" ${active === n.name ? raw('aria-current="page"') : ''}>${icon(n.icon, 26)}<span>${n.label}</span>${
      n.name === 'ledgers' && invites ? html`<span class="nav-badge" aria-label="${invites} 個邀請">${invites}</span>` : ''
    }</button>`,
  );
}

function viewPage() {
  switch (UI.route.name) {
    case 'ledger':
      return viewLedgerPage(UI.route.id, UI.route.tab);
    case 'ledgers':
      return viewLedgersPage();
    case 'members':
      return viewMembersPage();
    case 'settings':
      return viewSettingsPage();
    case 'stats':
      return viewStatsPage();
    case 'help':
      return viewHelpPage();
    case 'join':
      return viewJoinPage(UI.route.code);
    default:
      return viewHomePage();
  }
}

function viewApp() {
  if (CLOUD.phase !== 'ready') return html`${viewGate()}${viewToasts()}`;
  const r = UI.route;
  const showFab = r.name === 'home' || r.name === 'ledgers' || (r.name === 'ledger' && r.tab !== 'stats' && Q.ledger(r.id));
  const sheet = UI.sheet && SHEETS[UI.sheet.type] ? SHEETS[UI.sheet.type]() : '';
  const fabLabel = r.name === 'home' ? '記一筆' : '新增群組帳目';
  return html`<div class="app">
    <aside class="sidebar">
      <div class="brand"><img src="icon.svg" width="40" height="40" alt=""><h1 style="font-size:1.5rem">一起記</h1></div>
      ${navButtons()}
    </aside>
    <main class="main">${viewPage()}</main>
    ${showFab ? html`<button class="fab" data-act="fab" aria-label="${fabLabel}">${icon('plus', 32)}</button>` : ''}
    <nav class="bottom-nav">${navButtons()}</nav>
    ${sheet}
    ${viewToasts()}
  </div>`;
}

ACT.fab = () => {
  if (UI.route.name === 'home') return openTx();
  if (UI.route.name === 'ledger') return openExpense({ ledgerId: UI.route.id });
  const active = D.ledgers.filter((l) => !l.archived);
  if (!active.length) {
    toast('請先建立一個群組');
    return SKIP;
  }
  openExpense({ ledgerId: active[active.length - 1].id });
};

/* ---------------- 啟動 ---------------- */

function boot() {
  rootView = viewApp;
  UI.route = parseHash(location.hash);
  render();
  cloudBoot();

  // PWA：在 http(s) 網址上註冊 service worker（本機測試時略過）
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && location.hostname !== 'localhost') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker 註冊失敗', e));
  }
}

boot();
