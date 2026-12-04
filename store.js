/* =====================================================================
 * 一起記 — 資料層：localStorage 存取、資料操作
 * 所有 key 以 `yiqiji:` 為前綴，資料帶 schemaVersion 以便日後遷移
 * ===================================================================== */
'use strict';

const storage = {
  PREFIX: 'yiqiji:',
  get(key) {
    try {
      const raw = localStorage.getItem(this.PREFIX + key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(this.PREFIX + key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('儲存失敗', e);
      return false;
    }
  },
};

function nowISO() {
  return new Date().toISOString();
}

/** ISO 時間字串 → 本地時間「2026-12-03 07:59」（不含時間時只回日期） */
function localTime(iso, withTime = true) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return withTime ? `${dateStr(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : dateStr(d);
}

function defaultIncomeCategories(start) {
  return INCOME_CATEGORIES.map((c, i) => ({ ...c, id: uid(), kind: 'income', order: (start || 0) + i }));
}

function defaultData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    members: [],
    presets: [],
    ledgers: [], // 群組（共用帳本）
    expenses: [], // 群組帳目
    settlements: [],
    txs: [], // 個人收支 {id, type: out|in|move, amount, accountId, toAccountId, categoryId, title, date}
    accounts: [], // 個人帳戶 {id, name, emoji, initial, order, archived}
    categories: [...DEFAULT_CATEGORIES.map((c, i) => ({ ...c, id: uid(), order: i })), ...defaultIncomeCategories(DEFAULT_CATEGORIES.length)],
    templates: [],
    frequentItems: [],
    recurring: [],
    deleted: [],
    settings: {
      quickAmounts: [50, 100, 500, 1000],
      tags: ['#代墊', '#要報帳'],
      firstUseAt: nowISO(),
      budget: 0, // 每月總預算（0＝不設定）
      catBudgets: {}, // 分類預算 {categoryId: 金額}
      archived: {}, // 自己封存的群組 {groupId: true}（只影響自己）
    },
  };
}

function defaultAccounts() {
  return DEFAULT_ACCOUNTS.map((a, i) => ({ ...a, id: uid(), initial: 0, order: i, archived: false }));
}

/** 資料遷移：依 schemaVersion 逐版升級 */
function migrate(data) {
  const out = { ...data };
  const version = out.schemaVersion || 0;
  if (version < 1) {
    for (const k of ['members', 'presets', 'ledgers', 'expenses', 'settlements', 'templates', 'frequentItems', 'recurring']) out[k] = out[k] || [];
  }
  out.schemaVersion = SCHEMA_VERSION;
  return out;
}

/** 舊版（只存在本機）的資料：登入後可以搬到雲端 */
function loadLegacyData() {
  const raw = storage.get('data');
  if (!raw || !((raw.ledgers || []).length || (raw.expenses || []).length || (raw.members || []).length)) return null;
  return migrate(raw);
}

/* 目前資料（D）與畫面狀態（UI）。資料存在雲端（cloud.js），登入後才會載入 */
let D = defaultData();

function commit(patch) {
  D = { ...D, ...patch };
  if (typeof cloudAfterCommit === 'function') cloudAfterCommit(); // 把變動同步到雲端
}

/* ---------------- 查詢 ---------------- */

const Q = {
  member: (id) => D.members.find((m) => m.id === id),
  name: (id) => (id === FUND_ID ? '公基金' : (Q.member(id) || { name: '?' }).name),
  ledger: (id) => D.ledgers.find((l) => l.id === id),
  /** 自己的分類；找不到時用群組裡別人的分類（群組文件會附上用到的分類） */
  category: (id) => D.categories.find((c) => c.id === id) || Q.groupCategory(id),
  groupCategory(id) {
    for (const l of D.ledgers) {
      const c = (l.cats || []).find((x) => x.id === id);
      if (c) return c;
    }
    return undefined;
  },
  /** kind：'expense'（預設）或 'income' */
  categories: (kind) => [...D.categories].filter((c) => (c.kind || 'expense') === (kind || 'expense')).sort((a, b) => a.order - b.order),
  templates: () => [...D.templates].sort((a, b) => a.order - b.order),
  ledgerExpenses: (id) => D.expenses.filter((e) => e.ledgerId === id),
  account: (id) => D.accounts.find((a) => a.id === id),
  accounts: () => [...D.accounts].filter((a) => !a.archived).sort((a, b) => a.order - b.order),
  myUid: () => (typeof CLOUD !== 'undefined' && CLOUD.user ? CLOUD.user.uid : null),
  /** 「我」：給群組時，找群組裡綁定我的 Google 帳號的那位；不給群組時是自己的成員資料 */
  me(ledger) {
    if (!ledger) return D.settings.meId;
    const uidMe = Q.myUid();
    const hit = uidMe && ledger.memberIds.find((id) => (Q.member(id) || {}).uid === uidMe);
    if (hit) return hit;
    return ledger.memberIds.includes(D.settings.meId) ? D.settings.meId : undefined;
  },
  /** 成員名單裡要顯示的人：綁定我帳號的「分身」（在別人群組裡選的自己）不重複顯示 */
  visibleMembers: () => D.members.filter((m) => !(m.uid && m.uid === Q.myUid() && m.id !== D.settings.meId)),
  nodeName(id, ledger) {
    if (id === FUND_ID) {
      const c = ledger.fund ? Q.member(ledger.fund.custodianId) : null;
      return c ? `公基金（保管人：${c.name}）` : '公基金';
    }
    return Q.name(id);
  },
  isMemberUsed(id) {
    return (
      D.expenses.some((e) => e.shares.some((x) => x.memberId === id) || (e.paidBy.kind === 'members' && e.paidBy.payers.some((p) => p.memberId === id))) ||
      D.settlements.some((s) => s.fromId === id || s.toId === id) ||
      D.ledgers.some((l) => l.fund && l.fund.contributions.some((c) => c.memberId === id))
    );
  },
  /** 依「最近一起記帳的次數」排序（取最近 200 筆） */
  sortByUsage(members, expenses) {
    const recent = [...expenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
    const count = new Map();
    for (const e of recent) {
      const ids = new Set(e.shares.map((s) => s.memberId));
      if (e.paidBy.kind === 'members') e.paidBy.payers.forEach((p) => ids.add(p.memberId));
      ids.forEach((id) => count.set(id, (count.get(id) || 0) + 1));
    }
    return [...members].sort((a, b) => (count.get(b.id) || 0) - (count.get(a.id) || 0));
  },
};

/* ---------------- 操作 ---------------- */

function buildExpense(input, order) {
  const now = nowISO();
  return { ...input, id: input.id || uid(), shares: computeShares(input.amount, input.split, order), createdAt: input.createdAt || now, updatedAt: now };
}

/** 記錄刪除（只保留最近 2000 筆） */
function withTomb(id, ledgerId) {
  return [...D.deleted.filter((t) => t.id !== id), { id, ledgerId, at: nowISO() }].slice(-2000);
}

function swapOrder(list, id, dir) {
  const sorted = [...list].sort((a, b) => a.order - b.order);
  const i = sorted.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sorted.length) return list;
  [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  return sorted.map((x, k) => ({ ...x, order: k }));
}

const A = {
  addMember(name, emoji, extra) {
    const id = uid();
    const now = nowISO();
    commit({ members: [...D.members, { id, name: name.trim(), emoji: emoji || undefined, color: MEMBER_COLORS[D.members.length % MEMBER_COLORS.length], archived: false, createdAt: now, updatedAt: now, ...(extra || {}) }] });
    if (!D.settings.meId) A.updateSettings({ meId: id });
    return id;
  },
  updateMember(id, patch) {
    commit({ members: D.members.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: nowISO() } : m)) });
  },
  deleteMember(id) {
    if (Q.isMemberUsed(id)) return false;
    commit({
      members: D.members.filter((m) => m.id !== id),
      presets: D.presets.map((p) => ({ ...p, memberIds: p.memberIds.filter((x) => x !== id) })),
      ledgers: D.ledgers.map((l) => ({ ...l, memberIds: l.memberIds.filter((x) => x !== id) })),
      settings: D.settings.meId === id ? { ...D.settings, meId: undefined } : D.settings,
    });
    return true;
  },
  savePreset(p) {
    if (p.id && D.presets.some((x) => x.id === p.id)) commit({ presets: D.presets.map((x) => (x.id === p.id ? { ...x, ...p } : x)) });
    else commit({ presets: [...D.presets, { ...p, id: uid() }] });
  },
  deletePreset(id) {
    commit({ presets: D.presets.filter((p) => p.id !== id) });
  },

  addLedger(l) {
    const id = uid();
    const now = nowISO();
    commit({ ledgers: [...D.ledgers, { ...l, id, baseCurrency: 'TWD', archived: false, createdAt: now, updatedAt: now }] });
    return id;
  },
  updateLedger(id, patch) {
    // 封存只是自己的整理（記在自己的設定裡），不影響群組其他人
    const touch = Object.keys(patch).some((k) => k !== 'archived') ? { updatedAt: nowISO() } : {};
    const archived = 'archived' in patch ? { ...(D.settings.archived || {}), [id]: !!patch.archived } : null;
    commit({
      ledgers: D.ledgers.map((l) => (l.id === id ? { ...l, ...patch, ...touch } : l)),
      ...(archived ? { settings: { ...D.settings, archived } } : {}),
    });
  },
  duplicateLedger(id) {
    const src = Q.ledger(id);
    if (!src) return null;
    const nid = uid();
    const { memberUids, ownerUid, inviteCode, invitedEmails, cats, ...rest } = src; // 雲端欄位不複製，會當成新群組
    commit({
      ledgers: [...D.ledgers, { ...rest, id: nid, name: `${src.name}（複製）`, archived: false, createdAt: nowISO(), updatedAt: nowISO(), fund: src.fund ? { ...src.fund, contributions: [] } : undefined }],
    });
    return nid;
  },
  deleteLedger(id) {
    commit({
      ledgers: D.ledgers.filter((l) => l.id !== id),
      expenses: D.expenses.filter((e) => e.ledgerId !== id),
      settlements: D.settlements.filter((s) => s.ledgerId !== id),
      templates: D.templates.map((t) => (t.ledgerId === id ? { ...t, ledgerId: undefined } : t)),
    });
  },
  addContributions(ledgerId, list) {
    commit({
      ledgers: D.ledgers.map((l) =>
        l.id === ledgerId && l.fund
          ? { ...l, updatedAt: nowISO(), fund: { ...l.fund, contributions: [...l.fund.contributions, ...list.map((c) => ({ ...c, id: uid() }))] } }
          : l,
      ),
    });
  },
  removeContribution(ledgerId, cid) {
    commit({
      ledgers: D.ledgers.map((l) =>
        l.id === ledgerId && l.fund ? { ...l, updatedAt: nowISO(), fund: { ...l.fund, contributions: l.fund.contributions.filter((c) => c.id !== cid) } } : l,
      ),
      deleted: withTomb(cid, ledgerId),
    });
  },

  upsertExpense(e) {
    commit({ expenses: D.expenses.some((x) => x.id === e.id) ? D.expenses.map((x) => (x.id === e.id ? e : x)) : [...D.expenses, e] });
  },
  deleteExpense(id) {
    const e = D.expenses.find((x) => x.id === id);
    commit({ expenses: D.expenses.filter((x) => x.id !== id), deleted: e ? withTomb(id, e.ledgerId) : D.deleted });
    return e;
  },
  restoreExpense(e) {
    if (!D.expenses.some((x) => x.id === e.id)) commit({ expenses: [...D.expenses, { ...e, updatedAt: nowISO() }], deleted: D.deleted.filter((t) => t.id !== e.id) });
  },

  addSettlement(s) {
    const now = nowISO();
    commit({ settlements: [...D.settlements, { ...s, id: uid(), createdAt: now, updatedAt: now }] });
  },
  deleteSettlement(id) {
    const s = D.settlements.find((x) => x.id === id);
    commit({ settlements: D.settlements.filter((x) => x.id !== id), deleted: s ? withTomb(id, s.ledgerId) : D.deleted });
  },

  addCategory(c) {
    const id = uid();
    commit({ categories: [...D.categories, { ...c, id, order: D.categories.length }] });
    return id;
  },
  updateCategory(id, patch) {
    commit({ categories: D.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  },
  deleteCategory(id, moveTo) {
    commit({
      categories: Q.categories().filter((c) => c.id !== id).map((c, i) => ({ ...c, order: i })),
      expenses: D.expenses.map((e) => (e.categoryId === id ? { ...e, categoryId: moveTo } : e)),
      txs: D.txs.map((t) => (t.categoryId === id ? { ...t, categoryId: moveTo, updatedAt: nowISO() } : t)),
      templates: D.templates.map((t) => (t.categoryId === id ? { ...t, categoryId: moveTo } : t)),
      frequentItems: D.frequentItems.map((f) => (f.categoryId === id ? { ...f, categoryId: moveTo } : f)),
    });
  },
  moveCategory(id, dir) {
    // 支出、收入分類各自排序
    const kind = (Q.category(id) || {}).kind || 'expense';
    const same = D.categories.filter((c) => (c.kind || 'expense') === kind);
    const moved = swapOrder(same, id, dir);
    commit({ categories: D.categories.map((c) => moved.find((m) => m.id === c.id) || c) });
  },

  /* ---------- 個人收支 ---------- */
  upsertTx(t) {
    const now = nowISO();
    const saved = { ...t, id: t.id || uid(), createdAt: t.createdAt || now, updatedAt: now };
    commit({ txs: D.txs.some((x) => x.id === saved.id) ? D.txs.map((x) => (x.id === saved.id ? saved : x)) : [...D.txs, saved] });
    return saved;
  },
  deleteTx(id) {
    const t = D.txs.find((x) => x.id === id);
    commit({ txs: D.txs.filter((x) => x.id !== id) });
    return t;
  },
  restoreTx(t) {
    if (!D.txs.some((x) => x.id === t.id)) commit({ txs: [...D.txs, { ...t, updatedAt: nowISO() }] });
  },
  upsertAccount(a) {
    if (a.id && D.accounts.some((x) => x.id === a.id)) {
      commit({ accounts: D.accounts.map((x) => (x.id === a.id ? { ...x, ...a } : x)) });
      return a.id;
    }
    const id = uid();
    commit({ accounts: [...D.accounts, { initial: 0, archived: false, ...a, id, order: D.accounts.length }] });
    return id;
  },
  deleteAccount(id) {
    // 用過的帳戶只能封存，紀錄才不會壞掉
    if (D.txs.some((t) => t.accountId === id || t.toAccountId === id)) {
      commit({ accounts: D.accounts.map((x) => (x.id === id ? { ...x, archived: true } : x)) });
      return 'archived';
    }
    commit({ accounts: D.accounts.filter((x) => x.id !== id) });
    return 'deleted';
  },

  upsertTemplate(t) {
    const id = t.id || uid();
    const exists = D.templates.find((x) => x.id === id);
    if (exists) commit({ templates: D.templates.map((x) => (x.id === id ? { ...x, ...t, id, order: x.order } : x)) });
    else commit({ templates: [...D.templates, { ...t, id, order: D.templates.length }] });
    return id;
  },
  deleteTemplate(id) {
    commit({ templates: D.templates.filter((t) => t.id !== id), recurring: D.recurring.filter((r) => r.templateId !== id) });
  },
  moveTemplate(id, dir) {
    commit({ templates: swapOrder(D.templates, id, dir) });
  },

  upsertFrequentItem(i) {
    if (i.id && D.frequentItems.some((x) => x.id === i.id)) commit({ frequentItems: D.frequentItems.map((x) => (x.id === i.id ? { ...x, ...i } : x)) });
    else commit({ frequentItems: [...D.frequentItems, { usageCount: 0, ...i, id: uid() }] });
  },
  deleteFrequentItem(id) {
    commit({ frequentItems: D.frequentItems.filter((x) => x.id !== id) });
  },
  bumpFrequentItems(names) {
    const set = new Set(names.map((n) => n.trim()));
    commit({ frequentItems: D.frequentItems.map((f) => (set.has(f.name) ? { ...f, usageCount: f.usageCount + 1 } : f)) });
  },

  upsertRecurring(r) {
    if (r.id && D.recurring.some((x) => x.id === r.id)) commit({ recurring: D.recurring.map((x) => (x.id === r.id ? { ...x, ...r } : x)) });
    else commit({ recurring: [...D.recurring, { ...r, id: uid() }] });
  },
  deleteRecurring(id) {
    commit({ recurring: D.recurring.filter((x) => x.id !== id) });
  },
  /** 開啟網頁時：把到期的週期性帳目補建起來 */
  runDueRecurring() {
    const t = todayStr();
    const created = [];
    const rules = D.recurring.map((rule) => {
      if (!rule.active) return rule;
      const tpl = D.templates.find((x) => x.id === rule.templateId);
      const ledger = tpl && tpl.ledgerId ? Q.ledger(tpl.ledgerId) : null;
      if (!tpl || !ledger || !tpl.defaultAmount || ledger.archived) return rule;
      let next = rule.nextDate;
      for (let guard = 0; next <= t && guard < 60; guard++) {
        const amount = tpl.defaultAmount;
        let paidBy = tpl.paidBy || { kind: 'members', payers: [{ memberId: ledger.memberIds.includes(D.settings.meId) ? D.settings.meId : ledger.memberIds[0], amount }] };
        if (paidBy.kind === 'members' && paidBy.payers.length === 1) paidBy = { kind: 'members', payers: [{ memberId: paidBy.payers[0].memberId, amount }] };
        created.push(
          buildExpense(
            {
              id: `r${rule.id}${next.replace(/-/g, '')}`, // 固定 id：兩台裝置同時補建也不會重複
              ledgerId: ledger.id,
              date: next,
              title: tpl.title || tpl.name,
              categoryId: tpl.categoryId || Q.categories()[0].id,
              currency: 'TWD',
              originalAmount: amount,
              amount,
              paidBy,
              split: tpl.split || { mode: 'equal', memberIds: ledger.memberIds },
              note: '週期性帳目自動建立',
              tags: [],
            },
            ledger.memberIds,
          ),
        );
        next = advanceRecurring(rule, next);
      }
      return next === rule.nextDate ? rule : { ...rule, nextDate: next };
    });
    if (created.length) commit({ expenses: [...D.expenses.filter((e) => !created.some((c) => c.id === e.id)), ...created], recurring: rules });
    return created;
  },

  updateSettings(patch) {
    commit({ settings: { ...D.settings, ...patch } });
  },
  importData(data, mode) {
    if (mode === 'replace') {
      // 雲端版：覆蓋只換掉個人資料與設定；群組是大家共用的，只會加入、不會刪別人的東西
      const base = defaultData();
      const { ledgers, expenses, settlements, ...own } = data;
      commit({
        ...own,
        members: [...D.members.filter((m) => !(data.members || []).some((x) => x.id === m.id)), ...(data.members || [])],
        settings: { ...base.settings, ...data.settings, meId: D.settings.meId, archived: D.settings.archived },
        categories: data.categories && data.categories.length ? data.categories : base.categories,
        txs: data.txs || [],
        accounts: data.accounts && data.accounts.length ? data.accounts : D.accounts,
      });
      mode = 'merge';
      data = { ledgers, expenses, settlements };
    }
    const merge = (cur, inc) => {
      const ids = new Set(cur.map((x) => x.id));
      return [...cur, ...(inc || []).filter((x) => !ids.has(x.id))];
    };
    const s = data.settings || {};
    commit({
      members: merge(D.members, data.members),
      presets: merge(D.presets, data.presets),
      ledgers: merge(D.ledgers, data.ledgers),
      expenses: merge(D.expenses, data.expenses),
      settlements: merge(D.settlements, data.settlements),
      categories: merge(D.categories, data.categories),
      templates: merge(D.templates, data.templates),
      frequentItems: merge(D.frequentItems, data.frequentItems),
      recurring: merge(D.recurring, data.recurring),
      txs: merge(D.txs, data.txs),
      accounts: merge(D.accounts, data.accounts),
      settings: {
        ...D.settings,
        quickAmounts: [...new Set([...D.settings.quickAmounts, ...(s.quickAmounts || [])])],
        tags: [...new Set([...D.settings.tags, ...(s.tags || [])])],
        meId: D.settings.meId || s.meId,
      },
    });
  },
};

/* ---------------- 備份 ---------------- */

function backupJson() {
  return JSON.stringify({ app: 'yiqiji', exportedAt: nowISO(), ...D }, null, 2);
}

function parseBackup(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error('檔案不是有效的 JSON');
  }
  if (!raw || !Array.isArray(raw.ledgers) || !Array.isArray(raw.members) || !Array.isArray(raw.expenses)) throw new Error('這不是「一起記」的備份檔');
  const data = migrate(raw);
  delete data.app;
  delete data.exportedAt;
  return {
    data,
    summary: {
      members: data.members.length,
      ledgers: data.ledgers.length,
      expenses: data.expenses.length,
      settlements: (data.settlements || []).length,
      templates: (data.templates || []).length,
      exportedAt: raw.exportedAt,
    },
  };
}

function downloadText(filename, text, mime) {
  mime = mime || 'application/json';
  const blob = new Blob([mime === 'text/csv' ? '﻿' + text : text], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
