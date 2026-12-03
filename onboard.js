/* =====================================================================
 * 一起記 — 新手引導
 *
 * 第一次走到某個畫面時，把重點按鈕框起來（其他地方變暗），旁邊跳出小提示和箭頭。
 * - 一次只出現一個提示，按「知道了」或直接點框起來的按鈕就算看過
 * - 看過的記在 D.settings.tipsSeen；「略過全部」會設 D.settings.tipsOff
 * - 「設定」與「說明」可以重新播放
 * 引導層放在 #app 外面（#coach），不受整頁重繪影響，每次重繪後重新對齊位置。
 * ===================================================================== */
'use strict';

const isTouch = () => window.matchMedia('(hover: none)').matches;
const isVisible = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
/** 第一個看得到的元素（手機與電腦版的導覽列是不同的元素） */
const pickEl = (sel) => [...document.querySelectorAll(sel)].find(isVisible) || null;
const navEl = (route) => pickEl(`.bottom-nav [data-route="${route}"], .sidebar [data-route="${route}"]`);
const curLedger = () => (UI.route.name === 'ledger' ? Q.ledger(UI.route.id) : null);
const noSheet = () => !UI.sheet;
const expenseSheet = () => UI.sheet && UI.sheet.type === 'expense' && !UI.sheet.editingId;

/* 依順序檢查，第一個「條件成立、還沒看過、目標找得到」的提示會出現 */
const TIPS = [
  {
    id: 'welcome',
    when: () => noSheet() && UI.route.name === 'ledgers' && D.members.length === 0,
    target: () => navEl('members'),
    title: '👋 歡迎使用一起記！',
    text: '先到「成員」加入一起記帳的人（記得也加你自己）。',
  },
  {
    id: 'member-add',
    when: () => noSheet() && UI.route.name === 'members' && D.members.length === 0,
    target: () => pickEl('[data-fid="mp-name"]'),
    title: '輸入名字',
    text: '打一個名字，按「新增」。可以連續加好幾個人。',
  },
  {
    id: 'member-me',
    when: () => noSheet() && UI.route.name === 'members' && D.members.length > 0,
    target: () => pickEl('.star-on') || pickEl('[data-act="mp_setMe"]'),
    title: '⭐ 這是「我」',
    text: '第一個加的人會自動設成你。如果不是，點你自己名字旁的星星，帳本才會顯示「你」要付多少。',
  },
  {
    id: 'ledger-create',
    when: () => noSheet() && UI.route.name === 'ledgers' && D.members.length > 0 && D.ledgers.length === 0,
    target: () => pickEl('.page-head [data-act="openLedgerForm"]'),
    title: '建立第一本帳本',
    text: '室友、聚餐選「日常」；出去玩選「旅行」，還可以開公基金、記外幣。',
  },
  {
    id: 'ledger-open',
    when: () => noSheet() && UI.route.name === 'ledgers' && D.ledgers.some((l) => !l.archived),
    target: () => pickEl('.card.clickable[data-route="ledger"]'),
    title: '打開帳本',
    text: '點帳本進去記帳。',
  },
  {
    id: 'ledger-fab',
    when: () => noSheet() && curLedger() && UI.route.tab === 'list' && Q.ledgerExpenses(UI.route.id).length === 0,
    target: () => pickEl('.fab'),
    title: '記下第一筆帳吧！',
    text: '點這個「＋」新增一筆帳目。',
  },
  {
    id: 'expense-amount',
    when: expenseSheet,
    target: () => pickEl('.sheet .amount-display'),
    title: '① 輸入金額',
    text: '用下面的鍵盤輸入，也可以直接打算式，例如 120+80 或 900/3。',
  },
  {
    id: 'expense-payer',
    when: expenseSheet,
    target: () => {
      const b = pickEl('.sheet [data-act="ex_payer"]');
      return b ? b.closest('.chips') : null;
    },
    title: '② 誰付的錢？',
    text: '點頭像選付款人。好幾個人一起付就選「多人合付」。',
  },
  {
    id: 'expense-split',
    when: expenseSheet,
    target: () => {
      const b = pickEl('.sheet [data-act="ex_splitMode"]');
      return b ? b.closest('.segment') : null;
    },
    title: '③ 怎麼分？',
    text: '「均分」最常用；也可以指定金額、按份數，或一項一項記誰吃了什麼。最後按「記下來」。',
  },
  {
    id: 'ledger-row',
    when: () => noSheet() && curLedger() && UI.route.tab === 'list' && Q.ledgerExpenses(UI.route.id).length > 0,
    target: () => pickEl('.swipe-content'),
    title: '記好了 🎉',
    text: () => (isTouch() ? '點一下帳目可以修改；往左滑可以快速編輯或刪除。' : '點一下帳目可以修改或刪除。'),
  },
  {
    id: 'ledger-settle',
    when: () => noSheet() && curLedger() && UI.route.tab === 'list' && Q.ledgerExpenses(UI.route.id).length > 0,
    target: () => pickEl('.tabs [data-tab="settle"]') || pickEl('.tabs'),
    title: '誰該給誰多少？',
    text: '到「結算」看最少轉帳的結清方式，還能複製結算文字貼到 LINE。',
  },
  {
    id: 'settle-tab',
    when: () => noSheet() && curLedger() && UI.route.tab === 'settle',
    target: () => {
      const b = pickEl('[data-act="markPaid"]');
      return b ? b.closest('.card') || b : pickEl('[data-act="copySettle"]');
    },
    title: '結清方式',
    text: '這是最少次數的轉帳方式。轉完帳按「標記已還」，淨額就會歸零。',
  },
  {
    id: 'fund-tab',
    when: () => noSheet() && curLedger() && UI.route.tab === 'fund',
    target: () => pickEl('[data-act="openCollect"]'),
    title: '公基金怎麼用',
    text: '先「記錄繳交」每人放進去的錢。之後記帳時付款人選「公基金支付」，就會從這裡扣。',
  },
  {
    id: 'ledger-menu',
    when: () => noSheet() && curLedger() && UI.route.tab === 'list' && Q.ledgerExpenses(UI.route.id).length > 0,
    target: () => pickEl('[data-act="openLedgerMenu"]'),
    title: '分享給朋友',
    text: '想讓朋友也看到這本帳？從這裡選「分享給朋友（LINE）」。編輯帳本、匯出也在這裡。',
  },
  {
    id: 'help',
    when: () => noSheet() && D.settings.tipsSeen && D.settings.tipsSeen['ledger-menu'],
    target: () => navEl('help'),
    last: true,
    title: '有問題隨時看這裡',
    text: '「說明」有完整教學和常見問題。新手引導到這裡結束，祝記帳愉快！',
  },
];

/* ---------------- 引導層 ---------------- */

const COACH = { tip: null, el: null, timer: null };

function coachRoot() {
  let root = document.getElementById('coach');
  if (!root) {
    root = document.createElement('div');
    root.id = 'coach';
    document.body.appendChild(root);
  }
  return root;
}

function tipSeen(id) {
  return D.settings.tipsOff || !!(D.settings.tipsSeen && D.settings.tipsSeen[id]);
}
function markTip(id) {
  A.updateSettings({ tipsSeen: { ...(D.settings.tipsSeen || {}), [id]: true } });
}

function findTip() {
  if (D.settings.tipsOff) return null;
  for (const t of TIPS) {
    if (tipSeen(t.id)) continue;
    let ok = false;
    try {
      ok = t.when();
    } catch (e) {
      ok = false;
    }
    if (!ok) continue;
    const el = t.target();
    if (el && isVisible(el)) return { tip: t, el };
  }
  return null;
}

function hideCoach() {
  COACH.tip = null;
  COACH.el = null;
  const root = document.getElementById('coach');
  if (root) root.innerHTML = '';
}

function showCoach(tip, el, fresh) {
  COACH.tip = tip;
  COACH.el = el;
  const r0 = el.getBoundingClientRect();
  if (fresh && (r0.top < 60 || r0.bottom > window.innerHeight - 80)) el.scrollIntoView({ block: 'center' });
  const root = coachRoot();
  const text = typeof tip.text === 'function' ? tip.text() : tip.text;
  root.innerHTML = `<div class="coach-dim"></div><div class="coach-ring"></div>
    <div class="coach-bubble ${fresh ? 'fresh' : ''}" role="dialog" aria-live="polite">
      <div class="coach-arrow"></div>
      <b class="coach-title">${esc(tip.title)}</b>
      <p class="coach-text">${esc(text)}</p>
      <div class="coach-actions">
        <button class="coach-skip" data-coach="skip">略過新手引導</button>
        <button class="btn primary sm" data-coach="ok">${tip.last ? '完成 🎉' : '知道了'}</button>
      </div>
    </div>`;
  placeCoach();
}

/** 依目標的位置擺放：變暗層挖洞、外框、提示泡泡（放得下就放下面，否則放上面） */
function placeCoach() {
  const root = document.getElementById('coach');
  if (!root || !COACH.el || !root.firstChild) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const pad = 6;
  const r = COACH.el.getBoundingClientRect();
  const x = Math.max(2, r.left - pad);
  const y = Math.max(2, r.top - pad);
  const w = Math.min(W - 4, r.right + pad) - x;
  const h = Math.min(H - 4, r.bottom + pad) - y;
  const dim = root.querySelector('.coach-dim');
  // 挖一個洞：洞裡點得到下面的按鈕
  dim.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z M${x} ${y}h${w}v${h}h${-w}Z")`;
  Object.assign(root.querySelector('.coach-ring').style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });

  const bubble = root.querySelector('.coach-bubble');
  const arrow = root.querySelector('.coach-arrow');
  const bw = Math.min(320, W - 24);
  bubble.style.width = bw + 'px';
  const bh = bubble.offsetHeight;
  const below = y + h + 14 + bh < H - 8 || y < bh + 22;
  const top = below ? y + h + 14 : y - 14 - bh;
  const cx = x + w / 2;
  const bl = Math.max(12, Math.min(W - bw - 12, cx - bw / 2));
  Object.assign(bubble.style, { left: bl + 'px', top: Math.max(8, Math.min(H - bh - 8, top)) + 'px' });
  arrow.className = 'coach-arrow ' + (below ? 'up' : 'down');
  arrow.style.left = Math.max(18, Math.min(bw - 18, cx - bl)) - 9 + 'px';
}

/** 每次整頁重繪後呼叫：目前的提示跟著新元素對齊；沒有提示時稍等一下再找（等動畫結束） */
function coachAfterRender() {
  if (COACH.tip) {
    const t = COACH.tip;
    let still = false;
    try {
      still = !tipSeen(t.id) && t.when();
    } catch (e) {
      still = false;
    }
    const el = still ? t.target() : null;
    if (el && isVisible(el)) {
      COACH.el = el;
      placeCoach();
      return;
    }
    hideCoach();
  }
  clearTimeout(COACH.timer);
  COACH.timer = setTimeout(() => {
    if (COACH.tip) return;
    if (UI.toasts.length) return; // 等提示訊息（例如「已記下」＋分享）消失後再出現，避免擋住
    const found = findTip();
    if (!found) return;
    // 正在打字時不要跳出來擋住（例如連續新增成員），等離開輸入框再說
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !found.el.contains(a)) return;
    showCoach(found.tip, found.el, true);
  }, 450);
}
document.addEventListener('focusout', () => setTimeout(() => !COACH.tip && coachAfterRender(), 0));

function nextTip() {
  hideCoach();
  coachAfterRender();
}

// 引導層的按鈕；以及直接點框起來的目標時，也算看過
document.addEventListener(
  'click',
  (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-coach]');
    if (b) {
      ev.preventDefault();
      ev.stopPropagation();
      if (b.dataset.coach === 'skip') {
        A.updateSettings({ tipsOff: true });
        hideCoach();
        toast('已關閉新手引導，可到「說明」重新播放');
      } else {
        markTip(COACH.tip.id);
        nextTip();
      }
      return;
    }
    if (COACH.tip && COACH.el && COACH.el.contains(ev.target)) {
      markTip(COACH.tip.id);
      hideCoach();
    }
  },
  true,
);
window.addEventListener('resize', () => COACH.tip && placeCoach());
document.addEventListener('scroll', () => COACH.tip && placeCoach(), true);

/** 重新播放新手引導 */
ACT.replayTips = () => {
  A.updateSettings({ tipsSeen: {}, tipsOff: false });
  hideCoach();
  closeSheet();
  UI.toasts = []; // 有提示訊息時引導會等它消失，重播時直接清掉
  go({ name: 'ledgers' });
};
