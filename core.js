/* =====================================================================
 * 一起記 — 核心計算（純函式，不碰畫面與儲存）
 * 分攤、結算、公基金統計、算式、格式化、CSV
 * ===================================================================== */
'use strict';

const FUND_ID = 'FUND';
const SCHEMA_VERSION = 1;
const BACKUP_REMINDER_DAYS = 30;

const MEMBER_COLORS = ['#8FB3C7', '#A8BFA3', '#D4A5A0', '#D9C4A8', '#B9AFCB', '#9FBDB5', '#E2B89F', '#C7C29A', '#B7C4D8', '#D6B3C2'];
const CHART_COLORS = ['#8FB3C7', '#D4A5A0', '#A8BFA3', '#D9C4A8', '#B9AFCB', '#D98E5F', '#9FBDB5', '#C7C29A', '#D6B3C2', '#7A7472'];

const DEFAULT_CATEGORIES = [
  { name: '餐飲', emoji: '🍜', color: '#D4A5A0' },
  { name: '交通', emoji: '🚌', color: '#8FB3C7' },
  { name: '日用品', emoji: '🧻', color: '#A8BFA3' },
  { name: '購物', emoji: '🛍️', color: '#D6B3C2' },
  { name: '娛樂', emoji: '🎡', color: '#E2B89F' },
  { name: '居家', emoji: '🏠', color: '#C7C29A' },
  { name: '醫療', emoji: '💊', color: '#B7C4D8' },
  { name: '學習', emoji: '📚', color: '#9FBDB5' },
  { name: '住宿', emoji: '🏨', color: '#B9AFCB' },
  { name: '門票', emoji: '🎫', color: '#9FBDB5' },
  { name: '其他', emoji: '📌', color: '#D9C4A8' },
];

/** 收入分類（kind: 'income'） */
const INCOME_CATEGORIES = [
  { name: '薪水', emoji: '💼', color: '#A8BFA3' },
  { name: '獎金', emoji: '🎁', color: '#E2B89F' },
  { name: '兼職', emoji: '🧑‍💻', color: '#8FB3C7' },
  { name: '投資', emoji: '📈', color: '#9FBDB5' },
  { name: '零用錢', emoji: '🧧', color: '#D4A5A0' },
  { name: '其他收入', emoji: '💰', color: '#D9C4A8' },
];

const DEFAULT_ACCOUNTS = [
  { name: '現金', emoji: '👛' },
  { name: '銀行', emoji: '🏦' },
  { name: '信用卡', emoji: '💳' },
];
const ACCOUNT_EMOJIS = ['👛', '🏦', '💳', '🐷', '📱', '🚇', '💴', '🏧', '🎫', '🪙'];

const COMMON_CURRENCIES = [
  { code: 'JPY', name: '日圓', rate: 0.215 },
  { code: 'USD', name: '美元', rate: 32 },
  { code: 'KRW', name: '韓元', rate: 0.023 },
  { code: 'EUR', name: '歐元', rate: 35 },
  { code: 'HKD', name: '港幣', rate: 4.1 },
  { code: 'THB', name: '泰銖', rate: 0.95 },
  { code: 'CNY', name: '人民幣', rate: 4.4 },
];

/* ---------------- 小工具 ---------------- */

function uid() {
  const a = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const buf = new Uint8Array(10);
  (globalThis.crypto || { getRandomValues: (b) => b.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(buf);
  for (const b of buf) s += a[b % a.length];
  return s;
}

function sumInts(list) {
  let s = 0;
  for (const v of list) s += v;
  return s;
}

function unique(ids) {
  return [...new Set(ids)];
}

/* ---------------- 分攤（所有金額先以「分」精算） ---------------- */

/** 依成員名單順序排序；不在名單中的放最後並維持原順序 */
function sortByOrder(ids, order) {
  const idx = new Map(order.map((id, i) => [id, i]));
  return ids
    .map((id, i) => ({ id, i }))
    .sort((a, b) => (idx.has(a.id) ? idx.get(a.id) : order.length + a.i) - (idx.has(b.id) ? idx.get(b.id) : order.length + b.i))
    .map((x) => x.id);
}

/** 讓 map 中 ids 的值加總等於 total：依 ids 順序逐一 ±1 */
function fixDiff(map, total, ids) {
  if (ids.length === 0) return;
  let diff = total - sumInts(ids.map((id) => map.get(id) || 0));
  let i = 0;
  while (diff !== 0) {
    const id = ids[i % ids.length];
    const step = diff > 0 ? 1 : -1;
    map.set(id, (map.get(id) || 0) + step);
    diff -= step;
    i++;
  }
}

/** 整數 total 平均分給 ids，餘數從第一位起逐一分配（支援負數） */
function distributeInt(total, ids) {
  const out = new Map();
  const n = ids.length;
  if (n === 0) return out;
  const base = Math.trunc(total / n);
  let rem = total - base * n;
  const step = rem > 0 ? 1 : -1;
  for (const id of ids) {
    let v = base;
    if (rem !== 0) {
      v += step;
      rem -= step;
    }
    out.set(id, v);
  }
  return out;
}

/** 依權重分配整數 total，四捨五入後差額依順序逐一補扣 */
function allocateByWeight(total, weights) {
  const out = new Map();
  const list = weights.filter((w) => w.weight > 0);
  const W = list.reduce((s, w) => s + w.weight, 0);
  if (list.length === 0 || W <= 0) return out;
  for (const w of list) out.set(w.id, Math.round((total * w.weight) / W));
  fixDiff(out, total, list.map((w) => w.id));
  return out;
}

/** 「分」→ 元：各自四捨五入，再依成員順序補差額使總和等於 total（元） */
function finalizeCents(cents, total, order) {
  const ids = sortByOrder([...cents.keys()].filter((id) => (cents.get(id) || 0) !== 0), order);
  const yuan = new Map();
  for (const id of ids) yuan.set(id, Math.round((cents.get(id) || 0) / 100));
  fixDiff(yuan, total, ids);
  return ids.map((id) => ({ memberId: id, amount: yuan.get(id) || 0 }));
}

function itemCostCents(item) {
  return Math.round(item.unitPrice * item.quantity * 100);
}

function adjustmentCents(adj, subtotalTotalCents) {
  return adj.type === 'percent' ? Math.round((subtotalTotalCents * adj.value) / 100) : Math.round(adj.value * 100);
}

/** 逐項明細：每個品項先分攤，加總成每人小計，再分配調整項 */
function itemsBreakdown(items, adjustments, order) {
  const subtotalCents = new Map();
  for (const item of items) {
    const ids = sortByOrder(unique(item.memberIds), order);
    if (ids.length === 0) continue;
    distributeInt(itemCostCents(item), ids).forEach((v, id) => subtotalCents.set(id, (subtotalCents.get(id) || 0) + v));
  }
  const subtotalTotalCents = sumInts(subtotalCents.values());
  const participants = sortByOrder([...subtotalCents.keys()].filter((id) => subtotalCents.get(id) !== 0), order);
  const adjOut = adjustments.map((adj) => {
    const cents = adjustmentCents(adj, subtotalTotalCents);
    const perMember =
      adj.distribute === 'proportional' && subtotalTotalCents > 0
        ? allocateByWeight(cents, participants.map((id) => ({ id, weight: subtotalCents.get(id) })))
        : distributeInt(cents, participants);
    return { id: adj.id, label: adj.label, cents, perMember };
  });
  const totalCents = new Map();
  for (const id of participants) {
    let v = subtotalCents.get(id) || 0;
    for (const a of adjOut) v += a.perMember.get(id) || 0;
    totalCents.set(id, v);
  }
  return {
    subtotalCents,
    subtotalTotalCents,
    adjustments: adjOut,
    totalCents,
    grandTotalCents: subtotalTotalCents + sumInts(adjOut.map((a) => a.cents)),
  };
}

function itemsTotal(items, adjustments, order) {
  return Math.round(itemsBreakdown(items, adjustments, order).grandTotalCents / 100);
}

/**
 * 計算每人應負擔（整數元，總和必等於總額）。
 * 逐項明細以品項加總為準，呼叫端應確保 amount 與其一致。
 */
function computeShares(amount, split, order) {
  switch (split.mode) {
    case 'equal': {
      const ids = sortByOrder(unique(split.memberIds), order);
      return finalizeCents(allocateByWeight(amount * 100, ids.map((id) => ({ id, weight: 1 }))), amount, order);
    }
    case 'shares': {
      const ids = sortByOrder(unique(split.weights.filter((w) => w.weight > 0).map((w) => w.memberId)), order);
      const ws = ids.map((id) => ({ id, weight: split.weights.find((w) => w.memberId === id).weight }));
      return finalizeCents(allocateByWeight(amount * 100, ws), amount, order);
    }
    case 'exact': {
      const ids = sortByOrder(unique(split.amounts.filter((a) => a.amount !== 0).map((a) => a.memberId)), order);
      return ids.map((id) => ({
        memberId: id,
        amount: split.amounts.filter((a) => a.memberId === id).reduce((s, a) => s + a.amount, 0),
      }));
    }
    case 'items': {
      const b = itemsBreakdown(split.items, split.adjustments, order);
      return finalizeCents(b.totalCents, Math.round(b.grandTotalCents / 100), order);
    }
  }
  return [];
}

/** 檢查分攤是否有效，回傳錯誤訊息或 null */
function validateSplit(amount, split, order) {
  if (amount === 0 && split.mode !== 'items') return '請輸入金額';
  switch (split.mode) {
    case 'equal':
      return split.memberIds.length === 0 ? '請至少選一位參與者' : null;
    case 'shares':
      return split.weights.some((w) => w.weight > 0) ? null : '請至少讓一位成員有份數';
    case 'exact': {
      const s = split.amounts.reduce((t, a) => t + a.amount, 0);
      if (s === amount) return null;
      return s < amount ? `還剩 ${amount - s} 元未分配` : `超出總額 ${s - amount} 元`;
    }
    case 'items': {
      if (split.items.length === 0) return '請至少新增一個品項';
      if (split.items.some((i) => i.memberIds.length === 0)) return '每個品項都要指定負擔的人';
      const t = itemsTotal(split.items, split.adjustments, order);
      if (amount !== 0 && t !== amount) return `品項加總 ${t} 元與總額 ${amount} 元不符（差 ${amount - t} 元）`;
      return null;
    }
  }
  return null;
}

/** 依原本分攤比例拆出 portion 元（公基金不足時拆成兩筆用） */
function splitSharesPortion(shares, portion, order) {
  const ids = sortByOrder(shares.map((s) => s.memberId), order);
  const amountOf = (id) => shares.find((s) => s.memberId === id).amount;
  const map = allocateByWeight(portion, ids.map((id) => ({ id, weight: Math.max(0, amountOf(id)) })));
  return {
    first: ids.map((id) => ({ memberId: id, amount: map.get(id) || 0 })).filter((s) => s.amount !== 0),
    rest: ids.map((id) => ({ memberId: id, amount: amountOf(id) - (map.get(id) || 0) })).filter((s) => s.amount !== 0),
  };
}

/** 外幣換算成台幣整數元 */
function toBase(originalAmount, rateToBase) {
  return Math.round(Math.round(originalAmount * rateToBase * 100) / 100);
}

/* ---------------- 結算 ---------------- */

function fundActive(ledger, exps, sets) {
  return (
    !!ledger.fund &&
    (ledger.fund.enabled ||
      ledger.fund.contributions.length > 0 ||
      exps.some((e) => e.paidBy.kind === 'fund') ||
      sets.some((s) => s.fromId === FUND_ID || s.toId === FUND_ID))
  );
}

/**
 * 每人淨額 ＝ 實際付出 ＋ 繳給公基金 − 應負擔 ＋ 付出的還款 − 收到的還款
 * （A 還錢給 B：A 的淨額增加、B 的淨額減少，全部還完後皆歸零）
 * 公基金節點淨額 ＝ −（繳交 − 公基金支出 − 公基金退出的錢 ＋ 存回公基金的錢）
 */
function computeBalances(ledger, expenses, settlements) {
  const exps = expenses.filter((e) => e.ledgerId === ledger.id);
  const sets = settlements.filter((s) => s.ledgerId === ledger.id);
  const ids = [...ledger.memberIds];
  const addId = (id) => {
    if (id !== FUND_ID && !ids.includes(id)) ids.push(id);
  };
  exps.forEach((e) => {
    e.shares.forEach((s) => addId(s.memberId));
    if (e.paidBy.kind === 'members') e.paidBy.payers.forEach((p) => addId(p.memberId));
  });
  sets.forEach((s) => {
    addId(s.fromId);
    addId(s.toId);
  });
  (ledger.fund ? ledger.fund.contributions : []).forEach((c) => addId(c.memberId));

  const map = new Map(ids.map((id) => [id, { memberId: id, paid: 0, contributed: 0, share: 0, settledOut: 0, settledIn: 0, net: 0 }]));
  let fundSpent = 0;
  for (const e of exps) {
    if (e.paidBy.kind === 'members') e.paidBy.payers.forEach((p) => (map.get(p.memberId).paid += p.amount));
    else fundSpent += e.amount;
    e.shares.forEach((s) => (map.get(s.memberId).share += s.amount));
  }
  let fundContributed = 0;
  for (const c of ledger.fund ? ledger.fund.contributions : []) {
    map.get(c.memberId).contributed += c.amount;
    fundContributed += c.amount;
  }
  let fundOut = 0;
  let fundIn = 0;
  for (const s of sets) {
    if (s.fromId === FUND_ID) fundOut += s.amount;
    else map.get(s.fromId).settledOut += s.amount;
    if (s.toId === FUND_ID) fundIn += s.amount;
    else map.get(s.toId).settledIn += s.amount;
  }
  const members = ids.map((id) => {
    const b = map.get(id);
    b.net = b.paid + b.contributed - b.share + b.settledOut - b.settledIn;
    return b;
  });
  const nodes = members.map((m) => ({ id: m.memberId, net: m.net }));
  let fund = null;
  if (fundActive(ledger, exps, sets)) {
    const cash = fundContributed - fundSpent - fundOut + fundIn;
    fund = { contributed: fundContributed, spent: fundSpent, settledOut: fundOut, settledIn: fundIn, cash, net: -cash };
    nodes.push({ id: FUND_ID, net: fund.net });
  }
  return { members, fund, nodes };
}

/**
 * 最少轉帳建議（貪婪）：每次讓最大債務人付給最大債權人。
 * 金額相同時依節點順序（成員名單順序、公基金最後），結果固定。
 */
function minimalTransfers(nodes) {
  const order = nodes.map((n) => n.id);
  const bal = new Map(nodes.map((n) => [n.id, n.net]));
  const out = [];
  const pick = (sign) => {
    let best = null;
    let bestVal = 0;
    for (const id of order) {
      const v = bal.get(id) * sign;
      if (v > bestVal) {
        best = id;
        bestVal = v;
      }
    }
    return best;
  };
  for (let guard = 0; guard < 1000; guard++) {
    const creditor = pick(1);
    const debtor = pick(-1);
    if (!creditor || !debtor) break;
    const amt = Math.min(bal.get(creditor), -bal.get(debtor));
    if (amt <= 0) break;
    out.push({ fromId: debtor, toId: creditor, amount: amt });
    bal.set(creditor, bal.get(creditor) - amt);
    bal.set(debtor, bal.get(debtor) + amt);
  }
  return out;
}

/* ---------------- 公基金統計 ---------------- */

function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

function computeFundStats(ledger, expenses, settlements, today) {
  today = today || todayStr();
  const fund = ledger.fund;
  const exps = expenses.filter((e) => e.ledgerId === ledger.id && e.paidBy.kind === 'fund');
  const sets = settlements.filter((s) => s.ledgerId === ledger.id);
  const contributions = fund ? fund.contributions : [];
  const contributed = contributions.reduce((s, c) => s + c.amount, 0);
  const spent = exps.reduce((s, e) => s + e.amount, 0);
  const out = sets.filter((s) => s.fromId === FUND_ID).reduce((t, s) => t + s.amount, 0);
  const inn = sets.filter((s) => s.toId === FUND_ID).reduce((t, s) => t + s.amount, 0);
  const balance = contributed - spent - out + inn;

  const ids = [...ledger.memberIds];
  contributions.forEach((c) => !ids.includes(c.memberId) && ids.push(c.memberId));
  exps.forEach((e) => e.shares.forEach((s) => !ids.includes(s.memberId) && ids.push(s.memberId)));
  const rows = ids.map((id) => {
    const c = contributions.filter((x) => x.memberId === id).reduce((s, x) => s + x.amount, 0);
    const consumed = exps.reduce((s, e) => s + ((e.shares.find((x) => x.memberId === id) || {}).amount || 0), 0);
    return { memberId: id, contributed: c, consumed, equity: c - consumed };
  });

  let dailyAverage, daysLeft, daysElapsed;
  if (ledger.startDate) {
    const end = ledger.endDate && today > ledger.endDate ? ledger.endDate : today;
    daysElapsed = today < ledger.startDate ? 1 : Math.max(1, daysBetween(ledger.startDate, end) + 1);
    dailyAverage = Math.round(spent / daysElapsed);
    if (dailyAverage > 0) daysLeft = Math.floor(Math.max(0, balance) / dailyAverage);
  }
  const ratio = fund && fund.alertRatio != null ? fund.alertRatio : 0.15;
  const threshold = Math.round(contributed * ratio);
  return { contributed, spent, balance, rows, dailyAverage, daysLeft, daysElapsed, lowBalance: contributed > 0 && balance < threshold, threshold, ratio };
}

/* ---------------- 算式（不用 eval） ---------------- */

function evaluate(expr) {
  const src = String(expr).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '').replace(/\s+/g, '');
  if (!src) return null;
  let pos = 0;
  const peek = () => src[pos];
  function num() {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(pos));
    if (!m) return null;
    pos += m[0].length;
    return parseFloat(m[0]);
  }
  function factor() {
    const c = peek();
    if (c === '-') {
      pos++;
      const v = factor();
      return v === null ? null : -v;
    }
    if (c === '+') {
      pos++;
      return factor();
    }
    if (c === '(') {
      pos++;
      const v = expression();
      if (peek() === ')') pos++;
      return v;
    }
    return num();
  }
  function term() {
    let v = factor();
    while (v !== null && (peek() === '*' || peek() === '/')) {
      const op = src[pos++];
      const r = factor();
      if (r === null) return null;
      if (op === '*') v *= r;
      else {
        if (r === 0) return null;
        v /= r;
      }
    }
    return v;
  }
  function expression() {
    let v = term();
    while (v !== null && (peek() === '+' || peek() === '-')) {
      const op = src[pos++];
      const r = term();
      if (r === null) return null;
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const result = expression();
  if (result === null || pos < src.length || !Number.isFinite(result)) return null;
  return Math.round(result * 1e6) / 1e6;
}

/** 結尾若是運算子先去掉再算，用於即時預覽 */
function evaluateLoose(expr) {
  return evaluate(String(expr).replace(/[+\-*/×÷.(]+$/, ''));
}

function isExpression(expr) {
  return /[+\-*/×÷()]/.test(String(expr).replace(/^-/, ''));
}

/* ---------------- 格式化 ---------------- */

function money(n, opts) {
  opts = opts || {};
  const prefix = opts.prefix !== false;
  const abs = Math.abs(Math.round(n)).toLocaleString('en-US');
  const s = n < 0 ? '−' : opts.sign && n > 0 ? '+' : '';
  return `${s}${prefix ? 'NT$' : ''}${abs}`;
}

function foreignMoney(n, code) {
  const symbols = { JPY: '¥', USD: 'US$', EUR: '€', KRW: '₩', HKD: 'HK$', CNY: 'CN¥', THB: '฿', GBP: '£' };
  return `${symbols[code] || code + ' '}${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function todayStr() {
  return dateStr(new Date());
}

function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}

function daysInMonth(y, m0) {
  return new Date(y, m0 + 1, 0).getDate();
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

function dateLabel(s) {
  const d = parseDate(s);
  const t = todayStr();
  const base = `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`;
  if (s === t) return `今天 · ${base}`;
  if (s === addDays(t, -1)) return `昨天 · ${base}`;
  if (d.getFullYear() !== new Date().getFullYear()) return `${d.getFullYear()}年${base}`;
  return base;
}

function shortDate(s) {
  const d = parseDate(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/* ---------------- 週期性帳目日期 ---------------- */

function advanceRecurring(rule, from) {
  if (rule.frequency === 'weekly') return addDays(from, 7);
  const d = parseDate(from);
  const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
  const m = (d.getMonth() + 1) % 12;
  return dateStr(new Date(y, m, Math.min(rule.dayOfPeriod, daysInMonth(y, m))));
}

function firstRecurringDate(rule, from) {
  from = from || todayStr();
  const d = parseDate(from);
  if (rule.frequency === 'weekly') return addDays(from, (rule.dayOfPeriod - d.getDay() + 7) % 7);
  const thisMonth = dateStr(new Date(d.getFullYear(), d.getMonth(), Math.min(rule.dayOfPeriod, daysInMonth(d.getFullYear(), d.getMonth()))));
  return thisMonth >= from ? thisMonth : advanceRecurring(rule, from);
}

/* ---------------- CSV ---------------- */

function csvCell(v) {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 日期、名稱、分類、幣別、原幣金額、台幣金額、付款人、每位成員負擔各一欄 */
function ledgerCsv(ledger, expenses, members, categories) {
  const mm = new Map(members.map((m) => [m.id, m]));
  const cm = new Map(categories.map((c) => [c.id, c]));
  const exps = expenses.filter((e) => e.ledgerId === ledger.id).sort((a, b) => a.date.localeCompare(b.date));
  const ids = [...ledger.memberIds];
  exps.forEach((e) => e.shares.forEach((s) => !ids.includes(s.memberId) && ids.push(s.memberId)));
  const name = (id) => (mm.get(id) ? mm.get(id).name : id);
  const header = ['日期', '名稱', '分類', '幣別', '原幣金額', '台幣金額', '付款人', ...ids.map((id) => `${name(id)} 負擔`)];
  const rows = exps.map((e) => [
    e.date,
    e.title,
    cm.get(e.categoryId) ? cm.get(e.categoryId).name : '',
    e.currency,
    e.originalAmount,
    e.amount,
    e.paidBy.kind === 'fund' ? '公基金' : e.paidBy.payers.map((p) => (e.paidBy.payers.length > 1 ? `${name(p.memberId)} ${p.amount}` : name(p.memberId))).join(' / '),
    ...ids.map((id) => (e.shares.find((s) => s.memberId === id) || { amount: 0 }).amount),
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/** 產生可貼到 LINE 的結算文字 */
function settlementText(ledger, total, fundSpent, transfers, nameOf) {
  const custodian = ledger.fund ? nameOf(ledger.fund.custodianId) : '';
  const lines = [`【${ledger.name}】結算`, `總支出：${money(total)}${fundSpent > 0 ? `（公基金支付 ${money(fundSpent)}）` : ''}`];
  if (transfers.length === 0) lines.push('大家都結清了 🎉');
  for (const t of transfers) {
    const from = t.fromId === FUND_ID ? '公基金' : nameOf(t.fromId);
    const to = t.toId === FUND_ID ? '公基金' : nameOf(t.toId);
    const suffix = (t.fromId === FUND_ID || t.toId === FUND_ID) && custodian ? `（保管人：${custodian}）` : '';
    lines.push(`${from} → ${to} ${money(t.amount)}${suffix}`);
  }
  return lines.join('\n');
}
