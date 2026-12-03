/* =====================================================================
 * 一起記 — 用 LINE 連結分享帳本／單筆帳目給朋友
 *
 * 沒有伺服器：資料壓縮後直接放進連結（#/s/…），朋友點開後在他的手機合併。
 * 合併規則：
 *   - 同一筆帳目以「最後修改時間」較新的為準
 *   - 刪除也會同步（刪除紀錄 D.deleted），但刪除後對方又改過的就保留
 *   - 朋友的成員第一次出現時，可以對應到自己名單裡的人（記在 D.memberAliases）
 *   - 分類依名稱對應，找不到就新增
 * ===================================================================== */
'use strict';

const SHARE_MAX = 4500; // LINE 一則訊息上限約 5000 字，留一點給說明文字

/* ---------------- 編碼：JSON → 壓縮 → base64url ---------------- */

function b64urlFromBytes(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64url(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function pipeBytes(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}
async function encodeShare(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== 'undefined') {
    try {
      return 'z' + b64urlFromBytes(await pipeBytes(bytes, new CompressionStream('deflate-raw')));
    } catch (e) {
      /* 改用不壓縮 */
    }
  }
  return 'j' + b64urlFromBytes(bytes);
}
async function decodeShare(code) {
  let bytes;
  try {
    bytes = bytesFromB64url(code.slice(1));
  } catch (e) {
    throw new Error('分享連結不完整，請確認有整段複製');
  }
  if (code[0] === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('這個瀏覽器版本太舊，打不開分享連結，請更新後再試');
    try {
      bytes = await pipeBytes(bytes, new DecompressionStream('deflate-raw'));
    } catch (e) {
      throw new Error('分享連結不完整，請確認有整段複製');
    }
  } else if (code[0] !== 'j') throw new Error('看不懂這個分享連結');
  return checkSharePayload(JSON.parse(new TextDecoder().decode(bytes)));
}
function checkSharePayload(p) {
  if (!p || p.app !== 'yiqiji-share' || !p.ledger || !Array.isArray(p.expenses)) throw new Error('這不是「一起記」的分享內容');
  if (p.v > 1) throw new Error('這個分享來自較新版的一起記，請重新整理網頁後再試');
  p.members = p.members || [];
  p.categories = p.categories || [];
  p.settlements = p.settlements || [];
  p.deleted = p.deleted || [];
  if (p.pk) {
    p.expenses = p.expenses.map((x) => unpackExpense(x, p.ledger));
    delete p.pk;
  }
  return p;
}

/* 為了讓連結短一點：拿掉可以重新算出來的欄位（每人負擔由分法重算，跟記帳時用同一個成員順序） */
function packExpense(e) {
  const { ledgerId, shares, createdAt, ...x } = e;
  if (createdAt !== e.updatedAt) x.c = createdAt;
  if (!x.tags || !x.tags.length) delete x.tags;
  if (x.currency === 'TWD') {
    delete x.currency;
    if (x.originalAmount === x.amount) delete x.originalAmount;
  }
  return x;
}
function unpackExpense(x, ledger) {
  const { c, ...e } = x;
  const out = { ...e, ledgerId: ledger.id, tags: e.tags || [], currency: e.currency || 'TWD', createdAt: c || e.updatedAt };
  if (out.originalAmount === undefined) out.originalAmount = out.amount;
  out.shares = computeShares(out.amount, out.split, ledger.memberIds);
  return out;
}

/** 從貼上的文字找出分享碼（整段 LINE 訊息、網址或分享檔內容都可以） */
async function readShareText(text) {
  text = (text || '').trim();
  if (text.startsWith('{')) {
    try {
      return checkSharePayload(JSON.parse(text));
    } catch (e) {
      throw new Error(e instanceof SyntaxError ? '檔案內容不完整' : e.message);
    }
  }
  const m = text.match(/#\/s\/([zj][A-Za-z0-9_-]+)/);
  if (!m) throw new Error('找不到分享連結，請貼上朋友傳來的整段訊息');
  return decodeShare(m[1]);
}

/* ---------------- 產生分享內容 ---------------- */

const upd = (x) => x.updatedAt || x.createdAt || '';

/** 遞迴走過物件，把 map 裡的 id（字串值或物件的 key）換掉 */
function remapIds(obj, map) {
  if (typeof obj === 'string') return Object.prototype.hasOwnProperty.call(map, obj) ? map[obj] : obj;
  if (Array.isArray(obj)) return obj.map((x) => remapIds(x, map));
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const k of Object.keys(obj)) out[Object.prototype.hasOwnProperty.call(map, k) ? map[k] : k] = remapIds(obj[k], map);
    return out;
  }
  return obj;
}

/** 找出物件裡出現過的成員 id */
function collectMemberIds(obj, known, found) {
  if (typeof obj === 'string') {
    if (known.has(obj)) found.add(obj);
  } else if (Array.isArray(obj)) obj.forEach((x) => collectMemberIds(x, known, found));
  else if (obj && typeof obj === 'object') {
    for (const k of Object.keys(obj)) {
      if (known.has(k)) found.add(k);
      collectMemberIds(obj[k], known, found);
    }
  }
  return found;
}

function buildSharePayload(ledgerId, opts) {
  opts = opts || {};
  const l = Q.ledger(ledgerId);
  let expenses = Q.ledgerExpenses(ledgerId);
  let settlements = D.settlements.filter((s) => s.ledgerId === ledgerId);
  let deleted = D.deleted.filter((t) => t.ledgerId === ledgerId);
  if (opts.expenseId) {
    expenses = expenses.filter((e) => e.id === opts.expenseId);
    settlements = [];
    deleted = [];
  } else if (opts.since) {
    expenses = expenses.filter((e) => upd(e) > opts.since);
    settlements = settlements.filter((s) => upd(s) > opts.since);
    deleted = deleted.filter((t) => t.at > opts.since);
  }
  const { archived, lastSharedAt, ...ledger } = l;
  const known = new Set(D.members.map((m) => m.id));
  const memberIds = collectMemberIds([ledger, expenses, settlements], known, new Set(l.memberIds));
  const catIds = new Set(expenses.map((e) => e.categoryId));
  const me = Q.member(Q.me());
  return {
    app: 'yiqiji-share',
    v: 1,
    pk: 1,
    kind: opts.expenseId ? 'expense' : 'ledger',
    at: nowISO(),
    fromId: me ? me.id : undefined,
    from: me ? me.name : undefined,
    ledger,
    members: [...memberIds].map(Q.member).filter(Boolean).map((m) => ({ id: m.id, name: m.name, emoji: m.emoji, color: m.color })),
    categories: [...catIds].map(Q.category).filter(Boolean).map((c) => ({ id: c.id, name: c.name, emoji: c.emoji, color: c.color })),
    expenses: expenses.map(packExpense),
    settlements,
    deleted: deleted.map((t) => ({ id: t.id, at: t.at })),
  };
}

function shareUrl(code) {
  // openExternalBrowser=1：在 LINE 裡點開時改用手機的瀏覽器開啟，資料才會存到同一個地方
  return `${location.origin}${location.pathname}?openExternalBrowser=1#/s/${code}`;
}

/* ---------------- 收到分享：比對與合併 ---------------- */

/** 朋友的成員 → 本機成員。回傳 {map, unknown}；unknown 是需要使用者決定的人 */
function shareMemberMap(p, choices) {
  const map = {};
  const unknown = [];
  const taken = new Set();
  for (const m of p.members) {
    if (Q.member(m.id)) {
      map[m.id] = m.id;
      taken.add(m.id);
    } else if (D.memberAliases[m.id] && Q.member(D.memberAliases[m.id])) {
      map[m.id] = D.memberAliases[m.id];
      taken.add(map[m.id]);
    }
  }
  for (const m of p.members) {
    if (map[m.id]) continue;
    let choice = choices[m.id];
    if (choice === undefined) {
      const same = D.members.find((x) => !x.archived && x.name === m.name && !taken.has(x.id));
      choice = same ? same.id : 'new';
    }
    if (choice !== 'new') taken.add(choice);
    unknown.push({ member: m, choice });
    map[m.id] = choice === 'new' ? m.id : choice;
  }
  return { map, unknown };
}

function shareCategoryMap(p) {
  const map = {};
  const created = [];
  for (const c of p.categories) {
    if (Q.category(c.id)) map[c.id] = c.id;
    else {
      const same = D.categories.find((x) => x.name === c.name);
      if (same) map[c.id] = same.id;
      else {
        map[c.id] = c.id;
        created.push(c);
      }
    }
  }
  return { map, created };
}

function mergeById(curList, incList, tombs) {
  const seen = new Set();
  const out = [];
  for (const x of [...curList, ...incList]) {
    if (seen.has(x.id) || tombs.has(x.id)) continue;
    seen.add(x.id);
    out.push(x);
  }
  return out;
}

/** 算出合併結果（不寫入）。choices：成員對應的選擇 */
function analyzeShare(p, choices) {
  const mm = shareMemberMap(p, choices || {});
  const cm = shareCategoryMap(p);
  const idMap = {};
  for (const [k, v] of Object.entries({ ...mm.map, ...cm.map })) if (k !== v) idMap[k] = v;
  const inc = remapIds({ ledger: p.ledger, expenses: p.expenses, settlements: p.settlements }, idMap);
  const fromId = p.fromId ? mm.map[p.fromId] || p.fromId : null;

  const localTomb = new Map(D.deleted.map((t) => [t.id, t.at]));
  const incTomb = new Map(p.deleted.map((t) => [t.id, t.at]));

  // 帳本本身
  const local = Q.ledger(inc.ledger.id);
  let ledger;
  let ledgerChanged = false;
  if (!local) {
    ledger = { ...inc.ledger, archived: false };
  } else {
    const newer = upd(inc.ledger) > upd(local);
    const base = newer ? { ...inc.ledger, archived: local.archived, lastSharedAt: local.lastSharedAt } : local;
    const memberIds = [...local.memberIds, ...inc.ledger.memberIds.filter((id) => !local.memberIds.includes(id))];
    let fund = base.fund;
    if (fund && (local.fund || inc.ledger.fund)) {
      const allTombs = new Set([...localTomb.keys(), ...incTomb.keys()]);
      fund = { ...fund, contributions: mergeById((local.fund || {}).contributions || [], (inc.ledger.fund || {}).contributions || [], allTombs) };
    }
    ledger = { ...base, memberIds, fund };
    const cids = (l) => ((l.fund && l.fund.contributions) || []).map((c) => c.id).sort().join();
    ledgerChanged = newer || memberIds.length !== local.memberIds.length || cids(ledger) !== cids(local);
  }

  // 帳目與還款
  const diff = (localList, incList) => {
    const r = { add: [], update: [], remove: [], same: 0, skipped: 0 };
    const byId = new Map(localList.map((x) => [x.id, x]));
    for (const x of incList) {
      const cur = byId.get(x.id);
      if (!cur) {
        if (localTomb.has(x.id) && localTomb.get(x.id) >= upd(x)) r.skipped++;
        else r.add.push(x);
      } else if (upd(x) > upd(cur)) r.update.push({ from: cur, to: x });
      else r.same++;
    }
    for (const [id, at] of incTomb) {
      const cur = byId.get(id);
      if (cur && cur.ledgerId === ledger.id && upd(cur) <= at) r.remove.push(cur);
    }
    return r;
  };
  const exp = diff(D.expenses, inc.expenses);
  const set = diff(D.settlements, inc.settlements);
  const changes = exp.add.length + exp.update.length + exp.remove.length + set.add.length + set.update.length + set.remove.length;

  return {
    p,
    ledger,
    isNewLedger: !local,
    ledgerChanged,
    exp,
    set,
    changes,
    unknown: mm.unknown,
    newMembers: mm.unknown.filter((u) => u.choice === 'new').map((u) => u.member),
    aliases: mm.unknown.filter((u) => u.choice !== 'new').map((u) => [u.member.id, u.choice]),
    newCategories: cm.created,
    fromId,
  };
}

function applyShare(r, meId) {
  const now = nowISO();
  const removeIds = new Set([...r.exp.remove, ...r.set.remove].map((x) => x.id));
  const upsert = (list, d) => {
    const m = new Map(d.update.map((u) => [u.to.id, u.to]));
    return [...list.filter((x) => !removeIds.has(x.id)).map((x) => m.get(x.id) || x), ...d.add];
  };
  // 朋友的刪除紀錄也存下來，之後轉分享給其他人時一樣會刪
  const incTombs = r.p.deleted.map((t) => ({ id: t.id, at: t.at, ledgerId: r.ledger.id }));
  const aliases = { ...D.memberAliases };
  r.aliases.forEach(([from, to]) => (aliases[from] = to));
  const color = (i) => MEMBER_COLORS[(D.members.length + i) % MEMBER_COLORS.length];
  commit({
    members: [...D.members, ...r.newMembers.map((m, i) => ({ id: m.id, name: m.name, emoji: m.emoji, color: m.color || color(i), archived: false, createdAt: now }))],
    memberAliases: aliases,
    categories: [...D.categories, ...r.newCategories.map((c, i) => ({ id: c.id, name: c.name, emoji: c.emoji || '📌', color: c.color, order: D.categories.length + i }))],
    ledgers: r.isNewLedger ? [...D.ledgers, r.ledger] : D.ledgers.map((l) => (l.id === r.ledger.id ? r.ledger : l)),
    expenses: upsert(D.expenses, r.exp),
    settlements: upsert(D.settlements, r.set),
    deleted: [...D.deleted.filter((t) => !incTombs.some((x) => x.id === t.id)), ...incTombs].slice(-2000),
  });
  if (meId) A.updateSettings({ meId });
}

/* ---------------- 分享出去的畫面 ---------------- */

async function openShareOut(opts) {
  const l = Q.ledger(opts.ledgerId);
  if (!l) return;
  let guide = true;
  try {
    guide = localStorage.getItem('yiqiji:shareGuide') !== '0'; // 記住上次有沒有勾「附上使用說明」
  } catch (e) {}
  const sheet = { type: 'shareOut', ledgerId: l.id, expenseId: opts.expenseId, mode: 'all', url: '', busy: true, guide };
  openSheet(sheet);
  render();
  await refreshShareOut(sheet);
}

async function refreshShareOut(sheet) {
  const l = Q.ledger(sheet.ledgerId);
  sheet.busy = true;
  const since = sheet.mode === 'changes' ? l.lastSharedAt : undefined;
  const payload = buildSharePayload(l.id, { expenseId: sheet.expenseId, since });
  sheet.payload = payload;
  sheet.url = shareUrl(await encodeShare(payload));
  sheet.busy = false;
  // 整本太長，但有「上次分享後的變動」可以用時，自動切過去
  if (sheet.mode === 'all' && !sheet.expenseId && sheet.url.length > SHARE_MAX && l.lastSharedAt && !sheet.autoSwitched) {
    sheet.autoSwitched = true;
    sheet.mode = 'changes';
    return refreshShareOut(sheet);
  }
  if (UI.sheet === sheet) render();
}

function shareText(sheet) {
  const p = sheet.payload;
  const who = p.from ? `${p.from}` : '朋友';
  let what;
  if (p.kind === 'expense') {
    const e = p.expenses[0];
    what = `「${p.ledger.name}」的一筆帳：${e.title} ${money(e.amount)}`;
  } else {
    const n = p.expenses.length + p.settlements.length + p.deleted.length;
    what = sheet.mode === 'changes' ? `「${p.ledger.name}」的 ${n} 筆更新` : `帳本「${p.ledger.name}」（${p.expenses.length} 筆帳目）`;
  }
  const head = `【一起記】${who}分享了${what}，點連結加入或更新：\n${sheet.url}`;
  return sheet.guide === false ? head : `${head}\n\n${shareGuide(sheet)}`;
}

/** 附在訊息後面、給朋友看的使用說明。第一次分享這本帳本時給完整版，之後只給簡短版 */
function shareGuide(sheet) {
  const l = Q.ledger(sheet.ledgerId);
  const first = !(l && l.lastSharedAt) && sheet.mode !== 'changes';
  if (!first) {
    return [
      '📖 收到更新怎麼做：',
      '點上面的連結 → 看一下哪些帳有新增、修改或刪除 → 按「更新帳本」就同步好了。',
      '（請用上次開「一起記」的同一個瀏覽器）',
      '第一次用？打開後到下方「說明 → 跟朋友同步」看完整教學。',
    ].join('\n');
  }
  return [
    '📖 第一次使用說明：',
    '1. 點上面的連結，會打開「一起記」記帳網頁（不用下載 App、不用註冊）',
    '2. 第一次打開會問「這些人是誰」：名單裡已經有的人選「就是我的○○」，沒有的選「新增為新成員」',
    '3. 選「你是哪一位」，帳本才會顯示你要付或拿回多少',
    '4. 看完預覽按「加入這本帳本」就完成了',
    '',
    '🔄 之後我修改或新增帳目會再傳新連結，點開按「更新帳本」就會同步（兩邊都改過的帳，以最後修改的為準）。',
    '你自己也可以記帳，在帳本右上「⋯」→「分享給朋友」傳回給我。',
    '',
    '⚠️ 每次都用同一個瀏覽器打開，資料才會在一起。',
    '📱 如果你把一起記加到 iPhone 主畫面：長按連結選「拷貝」，到「帳本 → 收到分享」貼上。',
  ].join('\n');
}

SHEETS.shareOut = () => {
  const s = UI.sheet;
  const l = Q.ledger(s.ledgerId);
  const p = s.payload;
  const e = s.expenseId ? D.expenses.find((x) => x.id === s.expenseId) : null;
  const tooLong = !s.busy && s.url.length > SHARE_MAX;
  const changesCount = l.lastSharedAt && !s.expenseId ? buildSharePayload(l.id, { since: l.lastSharedAt }) : null;
  const nChanges = changesCount ? changesCount.expenses.length + changesCount.settlements.length + changesCount.deleted.length : 0;
  return viewSheet({
    title: e ? '分享這筆帳目' : '分享帳本給朋友',
    body: html`<div class="stack loose">
      <div class="card flat tint stack tight">
        ${
          e
            ? html`<b>${e.title} · ${money(e.amount)}</b><span class="small muted">${dateLabel(e.date)} · 帳本「${l.name}」</span>`
            : html`<b>${l.name}</b>${p ? html`<span class="small muted">${p.expenses.length} 筆帳目${p.settlements.length ? ` · ${p.settlements.length} 筆還款` : ''}${p.deleted.length ? ` · ${p.deleted.length} 筆刪除` : ''}</span>` : ''}`
        }
      </div>
      ${
        l.lastSharedAt && !e
          ? html`<div class="field"><span>要分享哪些</span>${segment('so_mode', s.mode, [
              { value: 'all', label: '整本帳本' },
              { value: 'changes', label: `上次分享後的變動（${nChanges}）` },
            ])}<span class="tiny muted">上次分享：${localTime(l.lastSharedAt)}</span></div>`
          : ''
      }
      ${s.mode === 'changes' && p && !p.expenses.length && !p.settlements.length && !p.deleted.length ? html`<div class="notice info small">上次分享之後沒有新的變動。</div>` : ''}
      ${
        tooLong
          ? html`<div class="notice warn small">內容比較多，連結有 ${s.url.length.toLocaleString()} 字，LINE 可能傳不出去。${
              l.lastSharedAt && !e && s.mode === 'all' ? '可以改選「上次分享後的變動」，或' : '可以'
            }改用下方「下載分享檔」，用 LINE 傳檔案給朋友。</div>`
          : ''
      }
      <div class="stack">
        <button class="btn primary block lg" data-act="so_line" ${s.busy ? 'disabled' : ''} style="background:#06C755;color:#fff">${icon('share', 20)} 用 LINE 傳送</button>
        <div class="row">
          <button class="btn grow" data-act="so_copy" ${s.busy ? 'disabled' : ''}>${icon('copy', 18)} 複製訊息</button>
          ${navigator.share ? html`<button class="btn grow" data-act="so_native" ${s.busy ? 'disabled' : ''}>${icon('upload', 18)} 其他 App</button>` : ''}
        </div>
        ${tooLong ? html`<button class="btn block" data-act="so_file">${icon('download', 18)} 下載分享檔</button>` : ''}
      </div>
      <label class="row small"><input type="checkbox" data-change="so_guide" ${s.guide !== false ? 'checked' : ''}>
        <span class="grow">訊息附上給朋友的使用說明</span></label>
      ${
        !s.busy && p
          ? html`<details class="share-preview"><summary class="small muted">預覽訊息內容</summary><pre>${shareText(s).replace(s.url, s.url.slice(0, 48) + '…（連結）')}</pre></details>`
          : ''
      }
      <p class="tiny muted">朋友點開連結後會先看到內容預覽，確認了才會加入。之後你修改或刪除帳目，再分享一次，朋友那邊就會跟著更新。</p>
      <p class="tiny muted">💡 如果朋友把「一起記」加到 iPhone 主畫面使用，請他長按連結選「拷貝」，再到「帳本 → 收到分享」貼上。</p>
    </div>`,
  });
};

/** 記下這本帳本的分享時間（只記在自己手機，給「上次分享後的變動」用；單筆分享不算） */
function markShared() {
  const s = UI.sheet;
  if (!s || s.expenseId || !s.payload) return;
  commit({ ledgers: D.ledgers.map((l) => (l.id === s.ledgerId ? { ...l, lastSharedAt: s.payload.at } : l)) });
}

ACT.so_mode = (d) => {
  UI.sheet.mode = d.v;
  refreshShareOut(UI.sheet);
};
ACT.so_guide = (v, el) => {
  UI.sheet.guide = el.checked;
  try {
    localStorage.setItem('yiqiji:shareGuide', el.checked ? '1' : '0');
  } catch (e) {}
};
ACT.so_line = () => {
  const text = shareText(UI.sheet);
  window.open('https://line.me/R/msg/text/?' + encodeURIComponent(text), '_blank', 'noopener');
  markShared();
  return SKIP;
};
ACT.so_copy = () => {
  const text = shareText(UI.sheet);
  const done = () => {
    markShared();
    toast('已複製，可以貼到 LINE 給朋友');
  };
  const fallback = () => {
    prompt('請手動複製以下文字', text);
    markShared();
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
  return SKIP;
};
ACT.so_native = () => {
  const text = shareText(UI.sheet);
  navigator.share({ text }).then(markShared, () => {});
  return SKIP;
};
ACT.so_file = () => {
  const s = UI.sheet;
  downloadText(`一起記分享-${s.payload.ledger.name}-${todayStr()}.json`, JSON.stringify(s.payload));
  markShared();
  toast('已下載分享檔，用 LINE「傳送檔案」給朋友');
  return SKIP;
};

ACT.shareLedger = () => {
  const id = UI.sheet && UI.sheet.id;
  openShareOut({ ledgerId: id });
  return SKIP;
};
ACT.shareExpense = (d) => {
  const e = D.expenses.find((x) => x.id === (d.id || (UI.sheet && UI.sheet.editingId)));
  if (!e) return toast('請先儲存這筆帳目');
  openShareOut({ ledgerId: e.ledgerId, expenseId: e.id });
  return SKIP;
};

/* ---------------- 收到分享的畫面 ---------------- */

async function receiveShare(promise) {
  try {
    const p = await promise;
    openSheet({ type: 'shareIn', p, choices: {}, meId: '' });
  } catch (e) {
    toast(e.message || '讀不到分享內容');
  }
  render();
}

/** 網址是 #/s/… 時：讀取後把網址換回帳本列表，重新整理才不會又跳出來 */
function checkShareHash() {
  const m = location.hash.match(/^#\/s\/([zj][A-Za-z0-9_-]+)/);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + '#/ledgers');
  receiveShare(decodeShare(m[1]));
  return true;
}

function changeRow(kind, e, meId) {
  const mine = meId ? (e.shares || []).find((x) => x.memberId === meId) : null;
  const tag = { add: ['新增', 'var(--sage)'], update: ['修改', 'var(--primary)'], remove: ['刪除', 'var(--rose)'] }[kind];
  return html`<div class="row" style="padding:6px 0;border-bottom:1.5px dashed var(--line,#ddd)">
    <span class="tiny b" style="background:${tag[1]};border-radius:8px;padding:2px 8px;white-space:nowrap">${tag[0]}</span>
    <div class="grow" style="min-width:0"><div class="b ellipsis" style="${kind === 'remove' ? 'text-decoration:line-through' : ''}">${e.title}</div>
      <div class="tiny muted">${shortDate(e.date)}${mine ? ` · 你負擔 ${money(mine.amount)}` : ''}</div></div>
    <span class="b">${money(e.amount)}</span>
  </div>`;
}

SHEETS.shareIn = () => {
  const s = UI.sheet;
  const r = analyzeShare(s.p, s.choices);
  const p = s.p;
  const needMe = !Q.me() || !r.ledger.memberIds.includes(Q.me());
  const meId = needMe ? s.meId : Q.me();
  const fromName = r.fromId ? (Q.member(r.fromId) || p.members.find((m) => m.id === p.fromId) || {}).name : p.from;
  const rows = [
    ...r.exp.add.map((e) => changeRow('add', e, meId)),
    ...r.exp.update.map((u) => changeRow('update', u.to, meId)),
    ...r.exp.remove.map((e) => changeRow('remove', e, meId)),
  ];
  const nSet = r.set.add.length + r.set.update.length + r.set.remove.length;
  const nothing = r.changes === 0 && !r.ledgerChanged && !r.isNewLedger;
  const localMembers = D.members.filter((m) => !m.archived);
  return viewSheet({
    title: '收到分享',
    body: html`<div class="stack loose">
      <div class="card flat tint stack tight">
        <span class="small">${fromName || '朋友'} 分享了${p.kind === 'expense' ? '一筆帳目' : '帳本'}</span>
        <b style="font-size:1.15rem">${r.isNewLedger ? '📒 新帳本：' : ''}${r.ledger.name}</b>
        <span class="small muted">${
          nothing
            ? '你的資料已經是最新的 ✓'
            : [
                r.exp.add.length && `新增 ${r.exp.add.length} 筆`,
                r.exp.update.length && `修改 ${r.exp.update.length} 筆`,
                r.exp.remove.length && `刪除 ${r.exp.remove.length} 筆`,
                nSet && `還款紀錄 ${nSet} 筆`,
                r.exp.same && `已是最新 ${r.exp.same} 筆`,
                r.ledgerChanged && !r.isNewLedger && '帳本設定有更新',
              ]
                .filter(Boolean)
                .join(' · ') || '沒有帳目變動'
        }</span>
      </div>

      ${
        r.unknown.length
          ? html`<div class="stack">
              <h3>這些人是誰？</h3>
              <p class="small muted">朋友名單裡的人，請對應到你名單裡的同一個人；沒有的話就新增。下次分享會自動記得。</p>
              ${r.unknown.map(
                (u) => html`<div class="row">${avatar(u.member, 34)}<b class="grow">${u.member.name}</b>
                  <select class="input sm" style="max-width:55%" data-change="si_map" data-id="${u.member.id}" aria-label="${u.member.name} 對應到">
                    <option value="new" ${u.choice === 'new' ? 'selected' : ''}>新增為新成員</option>
                    ${localMembers.map((m) => html`<option value="${m.id}" ${u.choice === m.id ? 'selected' : ''}>就是我的「${m.name}」</option>`)}
                  </select></div>`,
              )}
            </div>`
          : ''
      }

      ${
        needMe && !nothing
          ? html`<label class="field"><span>你是這本帳本裡的哪一位？（用來顯示你要付多少）</span>
              <select class="input" data-change="si_me"><option value="">先不指定</option>
                ${r.ledger.memberIds.map((id) => {
                  const m = Q.member(id) || r.newMembers.find((x) => x.id === id);
                  return m ? html`<option value="${id}" ${s.meId === id ? 'selected' : ''}>${m.name}</option>` : '';
                })}
              </select></label>`
          : ''
      }

      ${
        rows.length
          ? html`<div><h3 class="mb">內容</h3>${rows.slice(0, 30)}${rows.length > 30 ? html`<p class="tiny muted center mt">…還有 ${rows.length - 30} 筆</p>` : ''}</div>`
          : ''
      }
      ${r.exp.skipped ? html`<p class="tiny muted">有 ${r.exp.skipped} 筆你已經刪除，不會再加回來。</p>` : ''}
    </div>`,
    footer: nothing
      ? html`<div class="row"><button class="btn grow" data-act="closeSheet">關閉</button><button class="btn primary grow" data-act="go" data-route="ledger" data-id="${r.ledger.id}" data-tab="list">打開帳本</button></div>`
      : html`<button class="btn primary block lg" data-act="si_apply">${r.isNewLedger ? '加入這本帳本' : '更新帳本'}</button>`,
  });
};

ACT.si_map = (v, el) => (UI.sheet.choices[el.dataset.id] = v);
ACT.si_me = (v) => (UI.sheet.meId = v);
ACT.si_apply = () => {
  const s = UI.sheet;
  const r = analyzeShare(s.p, s.choices);
  const needMe = !Q.me() || !r.ledger.memberIds.includes(Q.me());
  applyShare(r, needMe ? s.meId : '');
  closeSheet();
  toast(r.isNewLedger ? `已加入帳本「${r.ledger.name}」` : `已更新「${r.ledger.name}」`);
  go({ name: 'ledger', id: r.ledger.id, tab: 'list' });
};

/* ---------------- 手動貼上（iPhone 主畫面 App、或連結被 LINE 截斷時） ---------------- */

ACT.openSharePaste = () => openSheet({ type: 'sharePaste', text: '' });
SHEETS.sharePaste = () =>
  viewSheet({
    title: '收到分享',
    body: html`<div class="stack loose">
      <p class="small">把朋友在 LINE 傳來的整段訊息（或連結）貼在下面：</p>
      <textarea class="input" rows="5" data-fid="sp-text" data-input="sp_text" placeholder="【一起記】…分享了… https://…">${UI.sheet.text}</textarea>
      <button class="btn primary block" data-act="sp_read">讀取</button>
      <div class="row"><span class="grow small muted">朋友傳的是分享檔？</span>
        <button class="btn sm" data-act="sp_pickFile">${icon('file', 16)} 選擇檔案</button>
        <input id="share-file" type="file" accept="application/json,.json" hidden data-change="sp_file"></div>
    </div>`,
  });
ACT.sp_text = (v) => {
  UI.sheet.text = v;
  return SKIP;
};
ACT.sp_read = () => {
  receiveShare(readShareText(UI.sheet.text));
  return SKIP;
};
ACT.sp_pickFile = () => {
  document.getElementById('share-file').click();
  return SKIP;
};
ACT.sp_file = (files) => {
  if (files && files[0]) files[0].text().then((t) => receiveShare(readShareText(t)));
  return SKIP;
};
