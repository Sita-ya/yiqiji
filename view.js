/* =====================================================================
 * 一起記 — 畫面引擎：樣板、重繪、事件委派、圖示、共用元件
 * 不依賴任何外部套件
 * ===================================================================== */
'use strict';

/* ---------------- 樣板 ---------------- */

class Raw {
  constructor(s) {
    this.s = s;
  }
}
const raw = (s) => new Raw(s);

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function toHtml(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(toHtml).join('');
  return esc(v);
}

/** 標記樣板：插入的值會自動跳脫，raw() 或巢狀 html`` 不跳脫 */
function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) out += toHtml(vals[i]);
  });
  return raw(out);
}

/* ---------------- 畫面狀態 ---------------- */

const UI = {
  route: { name: 'home' },
  sheet: null, // { type, ... }
  toasts: [],
  filters: null,
  showFilters: false,
  showArchivedLedgers: false,
  showArchivedMembers: false,
  statsMonth: todayStr().slice(0, 7),
  swipeOpen: null,
  bump: 0,
};

/* ---------------- 重繪（保留焦點與捲動位置） ---------------- */

let rootView = () => '';
let renderQueued = false;

function render() {
  const root = document.getElementById('app');
  const active = document.activeElement;
  const fid = active && active.dataset ? active.dataset.fid : null;
  let sel = null;
  try {
    if (fid && active.selectionStart != null) sel = [active.selectionStart, active.selectionEnd];
  } catch (e) {
    /* 部分欄位不支援選取範圍 */
  }
  const sheetBody = root.querySelector('.sheet-body');
  const sheetScroll = sheetBody ? sheetBody.scrollTop : 0;
  const sheetKey = sheetBody ? sheetBody.dataset.key : null;
  const hadSheet = !!root.querySelector('.sheet');
  const oldToasts = new Set([...root.querySelectorAll('.toast[data-tid]')].map((t) => t.dataset.tid));

  root.innerHTML = toHtml(rootView());

  // 已經打開的抽屜、已經出現的提示，重繪時不要再播一次進場動畫（不然每按一下都會跳）
  if (hadSheet) root.querySelectorAll('.sheet, .sheet-backdrop').forEach((el) => el.classList.add('settled'));
  root.querySelectorAll('.toast[data-tid]').forEach((t) => oldToasts.has(t.dataset.tid) && t.classList.add('settled'));

  const nb = root.querySelector('.sheet-body');
  if (nb && nb.dataset.key === sheetKey) nb.scrollTop = sheetScroll;
  if (fid) {
    const el = root.querySelector(`[data-fid="${CSS.escape(fid)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (sel) {
        try {
          el.setSelectionRange(sel[0], sel[1]);
        } catch (e) {
          /* ignore */
        }
      }
    }
  }
  document.body.style.overflow = UI.sheet ? 'hidden' : '';
  if (typeof coachAfterRender === 'function') coachAfterRender(); // 新手引導（onboard.js）
}

function rerender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    render();
  });
}

/* ---------------- 事件委派 ----------------
 * data-act="名稱"         點擊時呼叫 ACT[名稱](dataset, el, event)
 * data-input="名稱"       輸入時呼叫 ACT[名稱](el.value, el, event)
 * data-change="名稱"      變更時呼叫
 * data-enter="名稱"       按 Enter 時呼叫
 * 回傳 SKIP 則不重繪（打字時用，避免游標跳動）
 */
const ACT = {};
const SHEETS = {}; // 各種抽屜的畫面：SHEETS[type]()
const SKIP = 'skip-render';

function dispatch(name, arg, el, ev) {
  const fn = ACT[name];
  if (!fn) {
    console.warn('未定義的動作', name);
    return;
  }
  const r = fn(arg, el, ev);
  if (r !== SKIP) render();
}

document.addEventListener('click', (ev) => {
  if (swipe.suppressClick) {
    swipe.suppressClick = false;
    ev.preventDefault();
    ev.stopPropagation();
    return;
  }
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (UI.swipeOpen && !el.closest('.swipe-actions')) {
    UI.swipeOpen = null;
    if (el.closest('.swipe-content')) return render();
  }
  ev.preventDefault();
  dispatch(el.dataset.act, el.dataset, el, ev);
});

document.addEventListener('input', (ev) => {
  const el = ev.target.closest('[data-input]');
  if (!el) return;
  if (ev.isComposing) {
    // 注音／拼音組字中：只更新資料，不重繪
    ACT[el.dataset.input](el.value, el, ev);
    return;
  }
  dispatch(el.dataset.input, el.value, el, ev);
});

document.addEventListener('compositionend', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-input]');
  if (el) dispatch(el.dataset.input, el.value, el, ev);
});

document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-change]');
  if (!el) return;
  dispatch(el.dataset.change, el.type === 'checkbox' ? el.checked : el.type === 'file' ? el.files : el.value, el, ev);
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && UI.sheet) {
    ACT.closeSheet();
    render();
    return;
  }
  if (ev.key !== 'Enter' || ev.isComposing) return;
  const el = ev.target.closest('[data-enter]');
  if (el) {
    ev.preventDefault();
    dispatch(el.dataset.enter, el.value, el, ev);
  }
});

/* ---------------- 左滑列 ---------------- */
const swipe = { el: null, x0: 0, y0: 0, base: 0, locked: null, dx: 0, suppressClick: false };

document.addEventListener('pointerdown', (ev) => {
  if (ev.pointerType === 'mouse') return;
  const el = ev.target.closest('.swipe-content');
  if (!el) return;
  swipe.el = el;
  swipe.x0 = ev.clientX;
  swipe.y0 = ev.clientY;
  swipe.base = UI.swipeOpen === el.dataset.swipe ? -Number(el.dataset.width) : 0;
  swipe.locked = null;
  swipe.dx = swipe.base;
});
document.addEventListener('pointermove', (ev) => {
  const s = swipe;
  if (!s.el) return;
  const dx = ev.clientX - s.x0;
  const dy = ev.clientY - s.y0;
  if (!s.locked) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    s.locked = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
  }
  if (s.locked !== 'h') return;
  const w = Number(s.el.dataset.width);
  s.dx = Math.max(-w - 20, Math.min(0, s.base + dx));
  s.el.style.transition = 'none';
  s.el.style.transform = `translateX(${s.dx}px)`;
});
function endSwipe() {
  const s = swipe;
  if (!s.el) return;
  if (s.locked === 'h') {
    const w = Number(s.el.dataset.width);
    const open = s.dx < -w / 2;
    UI.swipeOpen = open ? s.el.dataset.swipe : null;
    s.el.style.transition = '';
    s.el.style.transform = `translateX(${open ? -w : 0}px)`;
    s.suppressClick = true;
    setTimeout(() => (s.suppressClick = false), 60);
  }
  s.el = null;
}
document.addEventListener('pointerup', endSwipe);
document.addEventListener('pointercancel', endSwipe);

/* ---------------- Toast ---------------- */
let toastSeq = 0;
function toast(text, opts) {
  opts = opts || {};
  const id = ++toastSeq;
  UI.toasts = [...UI.toasts.slice(-2), { id, text, actionLabel: opts.actionLabel, onAction: opts.onAction }];
  setTimeout(() => {
    UI.toasts = UI.toasts.filter((t) => t.id !== id);
    rerender();
  }, opts.ms || 3000);
  rerender();
}
ACT.toastAction = (d) => {
  const t = UI.toasts.find((x) => x.id === Number(d.id));
  UI.toasts = UI.toasts.filter((x) => x.id !== Number(d.id));
  if (t && t.onAction) t.onAction();
};

function viewToasts() {
  return html`<div class="toast-wrap" aria-live="polite">
    ${UI.toasts.map(
      (t) => html`<div class="toast" data-tid="${t.id}"><span class="grow">${t.text}</span>
        ${t.actionLabel ? html`<button class="btn sm toast-btn" data-act="toastAction" data-id="${t.id}">${t.actionLabel}</button>` : ''}</div>`,
    )}
  </div>`;
}

/* ---------------- 抽屜 ---------------- */
function openSheet(sheet) {
  UI.sheet = sheet;
  UI.swipeOpen = null;
}
function closeSheet() {
  UI.sheet = null;
}
// 從另一個抽屜打開的（例如記帳時新增分類），關閉時回到原本的抽屜
ACT.closeSheet = () => (UI.sheet && UI.sheet.back ? (UI.sheet = UI.sheet.back) : closeSheet());

function viewSheet({ title, body, footer, key }) {
  return html`<div class="sheet-backdrop" data-act="closeSheet"></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-grip"></div>
      <div class="sheet-head">
        <h2>${title}</h2>
        <button class="icon-btn plain" data-act="closeSheet" aria-label="關閉">${icon('x', 22)}</button>
      </div>
      <div class="sheet-body" data-key="${key || UI.sheet.type}">${body}</div>
      ${footer ? html`<div class="sheet-foot">${footer}</div>` : ''}
    </div>`;
}

/* ---------------- 圖示（手繪風線條，統一粗細） ---------------- */
const ICONS = {
  notebook: '<rect x="5" y="3" width="15" height="18" rx="3"/><path d="M9 3v18M12.5 8h4M12.5 12h4"/>',
  chart: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5"/><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  up: '<path d="M5 15l7-7 7 7"/>',
  arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  pencil: '<path d="M4 20l1-5L15.5 4.5a2.1 2.1 0 0 1 3 3L8 18z"/><path d="M13.5 6.5l3 3"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10h14V9M10 13h4"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>',
  funnel: '<path d="M3.5 5h17l-6.5 8v5.5l-4 2V13z"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M4.5 20h15"/>',
  upload: '<path d="M12 16V5M7 9.5l5-5 5 5M4.5 20h15"/>',
  backspace: '<path d="M8 5h12v14H8l-5.5-7z"/><path d="M11 9.5l5 5M16 9.5l-5 5"/>',
  warning: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  coins: '<ellipse cx="9" cy="7" rx="5.5" ry="2.8"/><path d="M3.5 7v4c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8V7"/><path d="M9.5 16.3c.9.3 2 .5 3 .5 3 0 5.5-1.3 5.5-2.8v-4c0-1-1-1.9-2.6-2.4M3.5 11v4c0 1.5 2.5 2.8 5.5 2.8"/>',
  userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5M18.5 8v6M15.5 11h6"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
  plane: '<path d="M10.5 3.5c.5-1 2.5-1 3 0l.5 6 6.5 4v2l-6.5-2-.5 4.5 2.5 2v1.5L12 20.5 8 21.5V20l2.5-2-.5-4.5-6.5 2v-2l6.5-4z"/>',
  house: '<path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5M10 20v-5.5h4V20"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9.3a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.4-2.7 4.2M12 17.6v.2"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3"/>',
  wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16.5" height="11.5" rx="2.5"/><path d="M15.5 13.75h2.5"/>',
  logout: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.7 4.7 0 0 0 7 18.5z"/>',
};

function icon(name, size, cls) {
  size = size || 20;
  return raw(
    `<svg class="ic ${cls || ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`,
  );
}

/* ---------------- 共用元件 ---------------- */

function avatar(member, size) {
  size = size || 34;
  if (!member) return html`<span class="avatar" style="width:${size}px;height:${size}px;background:var(--primary-light);font-size:${size * 0.45}px">?</span>`;
  const label = member.emoji || member.name.slice(0, 1);
  return html`<span class="avatar" title="${member.name}" style="width:${size}px;height:${size}px;background:${member.color};font-size:${size * (member.emoji ? 0.5 : 0.45)}px;${member.archived ? 'opacity:.6' : ''}">${label}</span>`;
}

function fundAvatar(size) {
  size = size || 34;
  return html`<span class="avatar fund-avatar" title="公基金" style="width:${size}px;height:${size}px;font-size:${size * 0.5}px">💰</span>`;
}

function nodeAvatar(id, size) {
  return id === FUND_ID ? fundAvatar(size) : avatar(Q.member(id), size);
}

function avatarStack(members, size, max) {
  size = size || 30;
  max = max || 6;
  return html`<span class="avatar-stack">${members.slice(0, max).map((m) => avatar(m, size))}${
    members.length > max ? html`<span class="avatar" style="width:${size}px;height:${size}px;background:var(--paper);font-size:${size * 0.38}px">+${members.length - max}</span>` : ''
  }</span>`;
}

function moneyEl(value, opts) {
  opts = opts || {};
  const tone = opts.tone === 'auto' ? (value > 0 ? 'pos' : value < 0 ? 'neg' : '') : opts.tone || '';
  return html`<span class="num ${tone} ${opts.cls || ''}">${money(value, opts)}</span>`;
}

function segment(act, value, options) {
  return html`<div class="segment" role="tablist">${options.map(
    (o) => html`<button type="button" role="tab" class="${o.value === value ? 'on' : ''}" data-act="${act}" data-v="${o.value}">${o.label}</button>`,
  )}</div>`;
}

function switchEl(act, checked, label) {
  return html`<label class="switch"><input type="checkbox" data-change="${act}" ${checked ? 'checked' : ''}><span class="track"></span><span>${label}</span></label>`;
}

/** 整數／小數輸入框（type=text 以保留游標位置） */
function numInput({ fid, act, value, cls, decimal, placeholder, label, style, extra }) {
  return html`<input class="input num-input ${cls || ''}" type="text" inputmode="${decimal ? 'decimal' : 'numeric'}" data-fid="${fid}" data-input="${act}" value="${value ? value : ''}" placeholder="${placeholder || '0'}" ${label ? raw(`aria-label="${esc(label)}"`) : ''} style="${style || ''}" ${raw(extra || '')}>`;
}

function parseNum(v, decimal) {
  const cleaned = String(v).replace(decimal ? /[^\d.\-]/g : /[^\d\-]/g, '');
  const n = decimal ? parseFloat(cleaned) : parseInt(cleaned, 10);
  return Number.isNaN(n) ? 0 : n;
}

function memberChips(act, members, selected, extraData) {
  return html`<div class="chips">${members.map((m) => {
    const on = selected.includes(m.id);
    return html`<button type="button" class="chip ${on ? 'on' : 'off'}" data-act="${act}" data-id="${m.id}" ${raw(extraData || '')}>${avatar(m, 26)}${m.name}</button>`;
  })}</div>`;
}

function emptyState(text, action, art) {
  return html`<div class="empty">${art === 'notebook' ? ART_NOTEBOOK : ART_PIGGY}<p class="muted" style="font-weight:700">${text}</p>${action || ''}</div>`;
}

const ART_PIGGY = raw(`<svg viewBox="0 0 160 120" fill="none" style="stroke:var(--art-line)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<ellipse cx="80" cy="112" rx="52" ry="5" style="fill:var(--art-shadow)" stroke="none"/>
<path d="M38 62c0-22 20-36 44-36 26 0 44 15 44 36 0 14-8 24-18 30v12h-14v-8c-6 1-14 1-22 0v8H58v-12c-6-3-12-8-15-14H32V62h6z" style="fill:var(--art-rose)"/>
<path d="M60 30l-6-14 16 8" style="fill:var(--art-rose)"/><circle cx="104" cy="56" r="3" style="fill:var(--art-eye)"/>
<path d="M126 64h8c4 0 6 3 6 6s-2 6-6 6h-6"/><path d="M70 34h22"/>
<rect x="72" y="8" width="18" height="18" rx="9" style="fill:var(--art-tea)"/><path d="M81 13v8"/></svg>`);

const ART_NOTEBOOK = raw(`<svg viewBox="0 0 160 120" fill="none" style="stroke:var(--art-line)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<ellipse cx="80" cy="112" rx="52" ry="5" style="fill:var(--art-shadow)" stroke="none"/>
<rect x="42" y="14" width="76" height="92" rx="10" style="fill:var(--art-paper)"/><path d="M42 14h16v92H42" style="fill:var(--art-blue)"/>
<path d="M70 38h34M70 54h34M70 70h22"/><path d="M120 70l14-14 8 8-14 14-10 2z" style="fill:var(--art-tea)"/></svg>`);

function sharePreview(shares) {
  if (!shares.length) return '';
  return html`<div class="preview-row">${shares.map(
    (s) => html`<span class="who">${avatar(Q.member(s.memberId), 24)}<span>${Q.name(s.memberId)}</span><span class="num">${money(s.amount, { prefix: false })}</span></span>`,
  )}</div>`;
}

function swipeRow(id, content, actions) {
  const width = actions.length * 72;
  const open = UI.swipeOpen === id;
  return html`<div class="swipe">
    <div class="swipe-actions">${actions.map(
      (a) => html`<button style="background:${a.color}" data-act="${a.act}" data-id="${a.id}">${icon(a.icon, 20)}<span class="tiny">${a.label}</span></button>`,
    )}</div>
    <div class="swipe-content" data-swipe="${id}" data-width="${width}" style="transform:translateX(${open ? -width : 0}px)">${content}</div>
  </div>`;
}

/* ---------- 深色模式：跟隨系統／淺色／深色，存在這台裝置 ---------- */
const THEME_KEY = 'yiqiji:theme';
function themePref() {
  try {
    return localStorage.getItem(THEME_KEY) || 'auto';
  } catch (e) {
    return 'auto';
  }
}
function applyTheme() {
  const p = themePref();
  const dark = p === 'dark' || (p === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#1D1A19' : '#FFFCF6');
}
if (window.matchMedia) {
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => themePref() === 'auto' && applyTheme();
  if (mq.addEventListener) mq.addEventListener('change', onChange);
  else if (mq.addListener) mq.addListener(onChange);
}
ACT.setTheme = (d) => {
  try {
    localStorage.setItem(THEME_KEY, d.v);
  } catch (e) {
    /* 無痕模式存不了，至少這次有效 */
  }
  applyTheme();
};
applyTheme();