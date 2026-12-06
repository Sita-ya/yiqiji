/* =====================================================================
 * 一起記 — 雲端：Google 登入 + Firebase Firestore 即時同步
 *
 * 雲端上的資料：
 *   users/{uid}/state/main          個人設定、分類、帳戶、成員名單、模板…（一份文件）
 *   users/{uid}/tx/{id}             個人收支
 *   groups/{gid}                    群組：v＝內容 JSON，memberUids＝已加入的 Google 帳號
 *   groups/{gid}/expenses/{id}      群組帳目
 *   groups/{gid}/settlements/{id}   還款紀錄
 *   invites/{code}                  邀請連結（讓還沒加入的人看得到群組名稱）
 *
 * 運作方式：畫面照舊只改 D（commit），每次 commit 後比對「上次同步的版本」，只把有變動的
 * 文件寫上去；別人改的東西透過即時監聽寫回 D 再重繪。
 * 沒有填 Firebase 設定時（在自己電腦上測試），改用「模擬後端」：資料存在瀏覽器裡，
 * 每個分頁可以登入不同的人，用來模擬多人同步。
 * ===================================================================== */
'use strict';

const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.12.5/';

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('無法載入 ' + src));
    document.head.appendChild(s);
  });
}

/* ---------------- 後端：Firebase ---------------- */

function firebaseBackend() {
  let auth;
  let db;
  let FV;
  const ref = (path) => db.doc(path);
  // { __union: [...] } / { __remove: [...] } → 陣列加入／移除
  const conv = (data) => {
    const out = {};
    for (const [k, v] of Object.entries(data)) out[k] = v && v.__union ? FV.arrayUnion(...v.__union) : v && v.__remove ? FV.arrayRemove(...v.__remove) : v;
    return out;
  };
  const changes = (snap) => snap.docChanges().map((c) => ({ type: c.type, id: c.doc.id, data: c.type === 'removed' ? null : c.doc.data() }));
  return {
    name: 'firebase',
    async init() {
      for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js']) await loadScript(FIREBASE_SDK + f);
      firebase.initializeApp(FIREBASE_CONFIG);
      auth = firebase.auth();
      db = firebase.firestore();
      FV = firebase.firestore.FieldValue;
      try {
        await db.enablePersistence({ synchronizeTabs: true }); // 離線也能用，連上網路後自動上傳
      } catch (e) {
        console.warn('離線快取未啟用：', e.code);
      }
    },
    onAuth(cb) {
      auth.onAuthStateChanged((u) => cb(u && { uid: u.uid, name: u.displayName || (u.email || '').split('@')[0], email: (u.email || '').toLowerCase(), photo: u.photoURL || '' }));
    },
    async signIn() {
      const p = new firebase.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      try {
        await auth.signInWithPopup(p);
      } catch (e) {
        // 有些手機瀏覽器擋彈出視窗，改用整頁跳轉登入
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) return auth.signInWithRedirect(p);
        throw e;
      }
    },
    signOut: () => auth.signOut(),
    get: (path) => ref(path).get().then((s) => (s.exists ? s.data() : null)),
    set: (path, data) => ref(path).set(conv(data)),
    update: (path, data) => ref(path).update(conv(data)),
    del: (path) => ref(path).delete(),
    watchDoc: (path, cb, err) => ref(path).onSnapshot({ includeMetadataChanges: false }, (s) => cb(s.exists ? s.data() : null, { fromCache: s.metadata.fromCache }), err),
    watchCol: (path, cb, err) => db.collection(path).onSnapshot((s) => cb(changes(s)), err),
    watchWhere: (col, field, value, cb, err) => db.collection(col).where(field, 'array-contains', value).onSnapshot((s) => cb(changes(s)), err),
  };
}

/* ---------------- 後端：本機模擬（測試用） ---------------- */

function mockBackend() {
  const KEY = 'yiqiji-mock:db';
  const USER_KEY = 'yiqiji-mock:user';
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (e) {
      return {};
    }
  };
  let db = read();
  const listeners = new Set();
  const notify = () => setTimeout(() => listeners.forEach((l) => l.check()), 0);
  const save = () => {
    localStorage.setItem(KEY, JSON.stringify(db));
    notify();
  };
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      db = read();
      notify();
    }
  });
  const apply = (cur, data) => {
    const out = { ...(cur || {}) };
    for (const [k, v] of Object.entries(data)) {
      if (v && v.__union) out[k] = [...new Set([...(out[k] || []), ...v.__union])];
      else if (v && v.__remove) out[k] = (out[k] || []).filter((x) => !v.__remove.includes(x));
      else out[k] = v;
    }
    return out;
  };
  const children = (col) => Object.keys(db).filter((p) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/'));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function listen(snapshot, cb) {
    let last = null;
    const l = {
      check() {
        const now = snapshot();
        const prev = last || {};
        const ch = [];
        for (const id of Object.keys(now)) if (prev[id] !== now[id]) ch.push({ type: id in prev ? 'modified' : 'added', id, data: JSON.parse(now[id]) });
        for (const id of Object.keys(prev)) if (!(id in now)) ch.push({ type: 'removed', id, data: null });
        const first = last === null;
        last = now;
        if (ch.length || first) cb(ch);
      },
    };
    listeners.add(l);
    setTimeout(() => l.check(), 0);
    return () => listeners.delete(l);
  }
  let authCb = () => {};
  const docSnap = (p) => (db[p] ? { d: JSON.stringify(db[p]) } : {});
  return {
    name: 'mock',
    async init() {},
    onAuth(cb) {
      authCb = cb;
      let u = null;
      try {
        u = JSON.parse(sessionStorage.getItem(USER_KEY));
      } catch (e) {
        /* 沒登入 */
      }
      setTimeout(() => cb(u), 0);
    },
    async signIn(preset) {
      const input = preset || prompt('【測試模式】模擬 Google 登入\n輸入名字（或 email）：', '小明');
      if (!input || !input.trim()) throw Object.assign(new Error('取消登入'), { code: 'auth/popup-closed-by-user' });
      const v = input.trim();
      const email = (v.includes('@') ? v : `${encodeURIComponent(v).replace(/%/g, '').toLowerCase()}@example.com`).toLowerCase();
      const name = v.includes('@') ? v.split('@')[0] : v;
      const u = { uid: 'u_' + btoa(unescape(encodeURIComponent(email))).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20), name, email, photo: '' };
      sessionStorage.setItem(USER_KEY, JSON.stringify(u));
      authCb(u);
    },
    async signOut() {
      sessionStorage.removeItem(USER_KEY);
      authCb(null);
    },
    get: async (p) => (db[p] ? clone(db[p]) : null),
    set: async (p, data) => {
      db[p] = apply(null, data);
      save();
    },
    update: async (p, data) => {
      if (!db[p]) throw Object.assign(new Error('文件不存在'), { code: 'not-found' });
      db[p] = apply(db[p], data);
      save();
    },
    del: async (p) => {
      delete db[p];
      save();
    },
    watchDoc: (p, cb) => listen(() => docSnap(p), () => cb(db[p] ? clone(db[p]) : null, { fromCache: false })),
    watchCol: (col, cb) => listen(() => Object.fromEntries(children(col).map((k) => [k.split('/').pop(), JSON.stringify(db[k])])), cb),
    watchWhere: (col, field, value, cb) =>
      listen(() => Object.fromEntries(children(col).filter((k) => (db[k][field] || []).includes(value)).map((k) => [k.split('/').pop(), JSON.stringify(db[k])])), cb),
  };
}

/* ---------------- 狀態 ---------------- */

const CLOUD = {
  backend: null,
  user: null,
  phase: 'boot', // boot | setup | signedOut | loading | ready | error
  error: '',
  online: navigator.onLine,
  groupSubs: new Map(), // gid → [取消監聽]
  unsubs: [],
  invites: [], // 用 Gmail 邀請我的群組
  pendingClaim: null, // 剛加入、還沒選「我是誰」的群組
  lastError: 0,
};

// 上次同步的版本（用來判斷哪些東西要寫上雲端）
const SYNC = { state: null, tx: new Map(), exp: new Map(), set: new Map(), group: new Map(), timer: null };

const STATE_KEYS = ['members', 'presets', 'categories', 'templates', 'frequentItems', 'recurring', 'accounts', 'settings'];
const GROUP_KEYS = ['name', 'type', 'memberIds', 'startDate', 'endDate', 'baseCurrency', 'foreignCurrencies', 'fund', 'createdAt', 'updatedAt'];
const PERSON_KEYS = ['id', 'name', 'emoji', 'color', 'uid', 'archived', 'createdAt', 'updatedAt'];
const CAT_KEYS = ['id', 'name', 'emoji', 'color'];

const pick = (o, keys) => {
  const out = {};
  keys.forEach((k) => {
    if (o[k] !== undefined) out[k] = o[k];
  });
  return out;
};
const jsonOf = (x) => JSON.stringify(x);
const userPath = (p) => `users/${CLOUD.user.uid}/${p}`;
const cloudMode = () => (CLOUD.backend ? CLOUD.backend.name : '');

/** 同一個人有兩個版本時，固定選「比較新」的那個（時間一樣就比內容），兩邊算出來一定一樣 */
function newerPerson(a, b) {
  const ka = (a.updatedAt || '') + jsonOf(pick(a, PERSON_KEYS));
  const kb = (b.updatedAt || '') + jsonOf(pick(b, PERSON_KEYS));
  return kb > ka ? b : a;
}
function mergeMembers(cur, incoming) {
  const map = new Map(cur.map((m) => [m.id, m]));
  let changed = false;
  for (const p of incoming) {
    const old = map.get(p.id);
    const next = old ? newerPerson(old, p) : p;
    if (next !== old) {
      map.set(p.id, old ? { ...old, ...pick(next, PERSON_KEYS) } : { ...p });
      changed = true;
    }
  }
  return changed ? [...map.values()] : cur;
}

/** 這個群組用到的人（現有成員＋帳目裡出現過的人） */
function groupPeopleIds(l) {
  const ids = new Set(l.memberIds);
  for (const e of D.expenses) {
    if (e.ledgerId !== l.id) continue;
    e.shares.forEach((s) => ids.add(s.memberId));
    if (e.paidBy.kind === 'members') e.paidBy.payers.forEach((p) => ids.add(p.memberId));
  }
  for (const s of D.settlements) {
    if (s.ledgerId !== l.id) continue;
    ids.add(s.fromId);
    ids.add(s.toId);
  }
  if (l.fund) (l.fund.contributions || []).forEach((c) => ids.add(c.memberId));
  ids.delete(FUND_ID);
  return [...ids];
}

/** 群組文件的內容（不含 memberUids 等雲端欄位） */
function groupV(l) {
  const people = groupPeopleIds(l)
    .map((id) => Q.member(id))
    .filter(Boolean)
    .map((m) => pick(m, PERSON_KEYS));
  const cats = [...(l.cats || [])];
  const used = new Set(D.expenses.filter((e) => e.ledgerId === l.id).map((e) => e.categoryId));
  for (const c of D.categories) if (used.has(c.id) && !cats.some((x) => x.id === c.id)) cats.push(pick(c, CAT_KEYS));
  return jsonOf({ ...pick(l, GROUP_KEYS), people, cats });
}

/* ---------------- 寫入 ---------------- */

function syncError(e, what) {
  console.error('同步失敗', what, e);
  if (Date.now() - CLOUD.lastError < 8000) return;
  CLOUD.lastError = Date.now();
  const denied = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
  toast(denied ? '雲端拒絕這個動作（權限不足）。若你是網站管理者，請確認 Firestore 規則已設定。' : '同步失敗，稍後會再試', { ms: 6000 });
}

function write(promiseFn, what) {
  try {
    promiseFn().catch((e) => syncError(e, what));
  } catch (e) {
    syncError(e, what);
  }
}

/** 每次 commit 後呼叫：稍等一下再一起上傳 */
function cloudAfterCommit() {
  if (CLOUD.phase !== 'ready') return;
  clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(flush, 250);
}

function diffDocs(list, map, pathOf) {
  const B = CLOUD.backend;
  const ids = new Set();
  for (const x of list) {
    ids.add(x.id);
    const k = map.get(x.id);
    if (k && k.ref === x) continue;
    const v = jsonOf(x);
    if (k && k.v === v) {
      k.ref = x;
      continue;
    }
    const path = pathOf(x);
    map.set(x.id, { ref: x, v, path });
    if (k && k.path !== path) write(() => B.del(k.path), k.path);
    write(() => B.set(path, { v, updatedAt: x.updatedAt || nowISO() }), path);
  }
  for (const [id, k] of [...map]) {
    if (!ids.has(id)) {
      map.delete(id);
      write(() => B.del(k.path), k.path);
    }
  }
}

function flush() {
  if (CLOUD.phase !== 'ready') return;
  clearTimeout(SYNC.timer);
  const B = CLOUD.backend;
  const me = CLOUD.user;
  const now = nowISO();

  const st = jsonOf(pick(D, STATE_KEYS));
  if (st !== SYNC.state) {
    SYNC.state = st;
    write(() => B.set(userPath('state/main'), { v: st, updatedAt: now }), 'state');
  }
  diffDocs(D.txs, SYNC.tx, (t) => userPath('tx/' + t.id));

  // 群組本身要先寫（新群組要先存在，帳目才寫得進去）
  let created = null;
  for (const l of D.ledgers) {
    const v = groupV(l);
    const known = SYNC.group.get(l.id);
    if (known === undefined) {
      const code = uid() + uid();
      SYNC.group.set(l.id, v);
      created = created || {};
      created[l.id] = { ownerUid: me.uid, memberUids: [me.uid], inviteCode: code, invitedEmails: [] };
      write(
        () =>
          B.set(`groups/${l.id}`, { v, memberUids: [me.uid], ownerUid: me.uid, inviteCode: code, invitedEmails: [], updatedAt: now }).then(() =>
            B.set(`invites/${code}`, { gid: l.id, name: l.name, by: me.uid, byName: me.name, at: now }),
          ),
        'group',
      );
    } else if (known !== v) {
      SYNC.group.set(l.id, v);
      write(() => B.update(`groups/${l.id}`, { v, updatedAt: now }), 'group');
    }
  }
  if (created) D = { ...D, ledgers: D.ledgers.map((l) => (created[l.id] ? { ...l, ...created[l.id] } : l)) };
  for (const gid of [...SYNC.group.keys()]) if (!D.ledgers.some((l) => l.id === gid)) SYNC.group.delete(gid);

  diffDocs(D.expenses, SYNC.exp, (e) => `groups/${e.ledgerId}/expenses/${e.id}`);
  diffDocs(D.settlements, SYNC.set, (s) => `groups/${s.ledgerId}/settlements/${s.id}`);
}

/* ---------------- 讀取（別人的變動） ---------------- */

/** 套用雲端來的資料：只改 D 並重繪（不會被當成自己的修改再上傳） */
function commitRemote(patch) {
  D = { ...D, ...patch };
  cloudAfterCommit(); // 合併後若跟雲端不同（例如成員名稱較新），會補寫一次
  rerender();
}

function recvState(data) {
  if (!data || data.v === SYNC.state) return;
  SYNC.state = data.v;
  const st = JSON.parse(data.v);
  const base = defaultData();
  const patch = {};
  STATE_KEYS.forEach((k) => {
    if (st[k] !== undefined) patch[k] = st[k];
  });
  patch.settings = { ...base.settings, ...(st.settings || {}) };
  // 成員：自己名單與群組裡的人，同一個人取較新的版本
  patch.members = mergeMembers(st.members || [], D.members);
  const arch = patch.settings.archived || {};
  patch.ledgers = D.ledgers.map((l) => (!!arch[l.id] !== !!l.archived ? { ...l, archived: !!arch[l.id] } : l));
  commitRemote(patch);
}

function applyDocChanges(key, map, changes, pathOf) {
  if (!changes.length) return;
  const list = [...D[key]];
  const idx = new Map(list.map((x, i) => [x.id, i]));
  const removed = new Set();
  let changed = false;
  for (const c of changes) {
    if (c.type === 'removed') {
      map.delete(c.id);
      if (idx.has(c.id)) {
        removed.add(c.id);
        changed = true;
      }
      continue;
    }
    if (!c.data || typeof c.data.v !== 'string') continue;
    const cur = idx.has(c.id) ? list[idx.get(c.id)] : null;
    if (cur && jsonOf(cur) === c.data.v) {
      map.set(c.id, { ref: cur, v: c.data.v, path: pathOf(cur) });
      continue;
    }
    const obj = JSON.parse(c.data.v);
    map.set(c.id, { ref: obj, v: c.data.v, path: pathOf(obj) });
    if (idx.has(c.id)) list[idx.get(c.id)] = obj;
    else {
      idx.set(c.id, list.length);
      list.push(obj);
    }
    changed = true;
  }
  if (changed) commitRemote({ [key]: removed.size ? list.filter((x) => !removed.has(x.id)) : list });
}

function recvGroup(gid, data) {
  let v;
  try {
    v = JSON.parse(data.v);
  } catch (e) {
    return;
  }
  const arch = D.settings.archived || {};
  const l = {
    ...pick(v, GROUP_KEYS),
    id: gid,
    cats: v.cats || [],
    memberUids: data.memberUids || [],
    ownerUid: data.ownerUid,
    inviteCode: data.inviteCode,
    invitedEmails: data.invitedEmails || [],
    archived: !!arch[gid],
  };
  SYNC.group.set(gid, data.v);
  const exists = D.ledgers.some((x) => x.id === gid);
  commitRemote({
    ledgers: exists ? D.ledgers.map((x) => (x.id === gid ? l : x)) : [...D.ledgers, l],
    members: mergeMembers(D.members, v.people || []),
  });
  if (!CLOUD.groupSubs.has(gid)) {
    const live = {};
    CLOUD.groupSubs.set(gid, [() => live.expenses && live.expenses(), () => live.settlements && live.settlements()]);
    const sub = (key, map, tries) => {
      live[key] = CLOUD.backend.watchCol(
        `groups/${gid}/${key}`,
        (ch) => applyDocChanges(key, SYNC[key === 'expenses' ? 'exp' : 'set'], ch, (x) => `groups/${gid}/${key}/${x.id}`),
        (e) => {
          // 剛建立的群組：手機這邊已經有了，雲端可能還沒存好，這時讀帳目會被拒絕 → 稍後自動重試
          const denied = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
          if (denied && tries < 8 && CLOUD.groupSubs.has(gid) && D.ledgers.some((l) => l.id === gid)) {
            setTimeout(() => CLOUD.groupSubs.has(gid) && sub(key, map, tries + 1), 700 * (tries + 1));
            return;
          }
          syncError(e, key);
        },
      );
    };
    sub('expenses', SYNC.exp, 0);
    sub('settlements', SYNC.set, 0);
  }
  if (CLOUD.pendingClaim === gid) {
    CLOUD.pendingClaim = null;
    openClaim(gid);
  }
}

/** 群組從我的清單消失（退出、被移除或被刪除）：只清本機，不會刪雲端資料 */
function forgetGroup(gid) {
  const subs = CLOUD.groupSubs.get(gid);
  if (subs) subs.forEach((u) => u());
  CLOUD.groupSubs.delete(gid);
  SYNC.group.delete(gid);
  for (const m of [SYNC.exp, SYNC.set]) for (const [id, k] of [...m]) if (k.path.startsWith(`groups/${gid}/`)) m.delete(id);
  D = {
    ...D,
    ledgers: D.ledgers.filter((l) => l.id !== gid),
    expenses: D.expenses.filter((e) => e.ledgerId !== gid),
    settlements: D.settlements.filter((s) => s.ledgerId !== gid),
  };
  if (UI.route.name === 'ledger' && UI.route.id === gid) go({ name: 'ledgers' });
  rerender();
}

function recvGroups(changes) {
  for (const c of changes) {
    if (c.type === 'removed') forgetGroup(c.id);
    else recvGroup(c.id, c.data);
  }
}

const INVITE_TOASTED = new Set(); // 每個邀請只提示一次
function recvInvites(changes) {
  const map = new Map(CLOUD.invites.map((i) => [i.gid, i]));
  for (const c of changes) {
    if (c.type === 'removed') map.delete(c.id);
    else if ((c.data.memberUids || []).includes(CLOUD.user && CLOUD.user.uid)) {
      // 已經是成員（例如用 LINE 連結加入過）：不是邀請，順手把自己的 Gmail 從邀請名單移掉
      map.delete(c.id);
      INVITE_TOASTED.add(c.id);
      CLOUD.backend.update(`groups/${c.id}`, { invitedEmails: { __remove: [CLOUD.user.email] } }).catch(() => {});
    } else {
      let name = '群組';
      try {
        name = JSON.parse(c.data.v).name;
      } catch (e) {
        /* 讀不到名稱 */
      }
      map.set(c.id, { gid: c.id, name, memberCount: (c.data.memberUids || []).length });
      const isNew = !INVITE_TOASTED.has(c.id);
      INVITE_TOASTED.add(c.id);
      if (isNew && CLOUD.phase === 'ready') toast(`有人邀請你加入「${name}」，到「群組」查看`, { actionLabel: '查看', onAction: () => go({ name: 'ledgers' }), ms: 6000 });
    }
  }
  CLOUD.invites = [...map.values()].filter((i) => !Q.ledger(i.gid));
  rerender();
}

/* ---------------- 登入後載入 ---------------- */

function resetSync() {
  CLOUD.unsubs.forEach((u) => u());
  CLOUD.unsubs = [];
  CLOUD.groupSubs.forEach((subs) => subs.forEach((u) => u()));
  CLOUD.groupSubs.clear();
  CLOUD.invites = [];
  clearTimeout(SYNC.timer);
  SYNC.state = null;
  SYNC.tx.clear();
  SYNC.exp.clear();
  SYNC.set.clear();
  SYNC.group.clear();
}

async function startSession(user) {
  resetSync();
  CLOUD.user = user;
  CLOUD.phase = 'loading';
  D = defaultData();
  closeSheet();
  render();
  const B = CLOUD.backend;

  // 先等個人資料文件：有＝老朋友，沒有＝第一次登入
  const first = await new Promise((resolve) => {
    let done = false;
    const un = B.watchDoc(
      userPath('state/main'),
      (data, meta) => {
        if (!done) {
          if (!data && meta && meta.fromCache) return; // 離線快取裡沒有，等伺服器回覆，避免把雲端資料當成空的
          done = true;
          resolve({ data });
          return;
        }
        recvState(data);
      },
      (e) => {
        if (!done) {
          done = true;
          resolve({ error: e });
        }
      },
    );
    CLOUD.unsubs.push(un);
  });
  if (CLOUD.user !== user) return; // 等待期間登出了
  if (first.error) {
    CLOUD.phase = 'error';
    CLOUD.error = first.error.code === 'permission-denied' ? '雲端拒絕讀取資料（權限不足），請確認 Firestore 規則已設定。' : '無法連上雲端：' + (first.error.message || first.error);
    render();
    return;
  }

  let isNew = false;
  if (first.data) recvState(first.data);
  else {
    isNew = true;
    setupNewUser(user);
  }
  ensureMe(user);

  CLOUD.unsubs.push(
    B.watchCol(userPath('tx'), (ch) => applyDocChanges('txs', SYNC.tx, ch, (t) => userPath('tx/' + t.id)), (e) => syncError(e, 'tx')),
    B.watchWhere('groups', 'memberUids', user.uid, recvGroups, (e) => syncError(e, 'groups')),
  );
  if (user.email) CLOUD.unsubs.push(B.watchWhere('groups', 'invitedEmails', user.email, recvInvites, () => {}));

  CLOUD.phase = 'ready';
  flush();
  onRoute();

  if (isNew) {
    const legacy = loadLegacyData();
    if (legacy) openSheet({ type: 'migrate', legacy });
    render();
  }
  // 週期性帳目：等群組帳目載入後再補建
  setTimeout(() => {
    if (CLOUD.phase !== 'ready' || CLOUD.user !== user) return;
    const created = A.runDueRecurring();
    if (created.length) toast(`已自動建立 ${created.length} 筆週期性帳目：${[...new Set(created.map((e) => e.title))].join('、')}`, { ms: 5000 });
  }, 2500);
}

/** 第一次登入：建立預設帳戶、分類 */
function setupNewUser(user) {
  const base = defaultData();
  D = { ...base, accounts: defaultAccounts() };
}

/** 確保「我」這個成員存在，並綁定 Google 帳號 */
function ensureMe(user) {
  const me = Q.member(D.settings.meId);
  if (!me) {
    const id = uid();
    const now = nowISO();
    D = {
      ...D,
      members: [...D.members, { id, name: user.name || '我', color: MEMBER_COLORS[D.members.length % MEMBER_COLORS.length], uid: user.uid, archived: false, createdAt: now, updatedAt: now }],
      settings: { ...D.settings, meId: id },
    };
  } else if (me.uid !== user.uid) {
    D = { ...D, members: D.members.map((m) => (m.id === me.id ? { ...m, uid: user.uid, updatedAt: nowISO() } : m)) };
  }
  if (!D.accounts.length) D = { ...D, accounts: defaultAccounts() };
  if (!D.categories.some((c) => c.kind === 'income')) D = { ...D, categories: [...D.categories, ...defaultIncomeCategories(D.categories.length)] };
}

/* ---------------- 舊資料搬家 ---------------- */

SHEETS.migrate = () => {
  const L = UI.sheet.legacy;
  return viewSheet({
    title: '搬移這台裝置的舊資料',
    body: html`<div class="stack loose">
      <p>這台裝置上有以前的「一起記」資料：</p>
      <div class="card flat tint small">成員 ${L.members.length} 位 · 帳本 ${L.ledgers.length} 本 · 帳目 ${L.expenses.length} 筆</div>
      <p class="small muted">搬過去之後，舊帳本會變成你的群組，可以邀請朋友加入一起即時同步。這台裝置上的原始資料會保留，不會刪除。</p>
    </div>`,
    footer: html`<div class="row"><button class="btn" data-act="mg_skip">先不要</button><button class="btn primary grow lg" data-act="mg_run">搬到我的帳號</button></div>`,
  });
};
ACT.mg_skip = () => {
  storage.set('migrateSkipped', true);
  closeSheet();
};
ACT.mg_run = () => {
  const L = UI.sheet.legacy;
  const meUid = CLOUD.user.uid;
  const oldMe = L.settings && L.settings.meId && L.members.find((m) => m.id === L.settings.meId);
  const now = nowISO();
  let members = L.members.map((m) => ({ ...m, updatedAt: m.updatedAt || now, ...(oldMe && m.id === oldMe.id ? { uid: meUid } : {}) }));
  // 舊資料有「我」：用舊的取代剛剛自動建立的
  const autoMe = Q.member(D.settings.meId);
  const keepAuto = !oldMe;
  if (keepAuto && autoMe) members = [autoMe, ...members];
  const income = D.categories.filter((c) => c.kind === 'income');
  const cats = (L.categories && L.categories.length ? L.categories : D.categories.filter((c) => c.kind !== 'income')).map((c) => ({ ...c, kind: c.kind || 'expense' }));
  commit({
    members: [...D.members.filter((m) => m.id !== (autoMe && !keepAuto ? autoMe.id : '') && !members.some((x) => x.id === m.id)), ...members],
    presets: L.presets || [],
    ledgers: (L.ledgers || []).map((l) => {
      const { lastSharedAt, ...rest } = l;
      return { ...rest, updatedAt: l.updatedAt || now };
    }),
    expenses: L.expenses || [],
    settlements: L.settlements || [],
    categories: [...cats, ...income.map((c, i) => ({ ...c, order: cats.length + i }))],
    templates: L.templates || [],
    frequentItems: L.frequentItems || [],
    recurring: L.recurring || [],
    settings: {
      ...D.settings,
      quickAmounts: (L.settings && L.settings.quickAmounts) || D.settings.quickAmounts,
      tags: (L.settings && L.settings.tags) || D.settings.tags,
      meId: oldMe ? oldMe.id : D.settings.meId,
      archived: Object.fromEntries((L.ledgers || []).filter((l) => l.archived).map((l) => [l.id, true])),
      tipsSeen: { ...(L.settings && L.settings.tipsSeen), ...(D.settings.tipsSeen || {}) },
    },
  });
  storage.set('migratedAt', now);
  closeSheet();
  toast(`已搬移 ${L.ledgers.length} 本帳本、${L.expenses.length} 筆帳目到你的帳號`);
};

/* ---------------- 群組：邀請、加入、退出 ---------------- */

function inviteUrl(code) {
  // openExternalBrowser=1：在 LINE 裡點開時改用手機瀏覽器（LINE 內建瀏覽器不能用 Google 登入）
  return `${location.origin}${location.pathname}?openExternalBrowser=1#/join/${code}`;
}

function inviteText(l) {
  const me = CLOUD.user ? CLOUD.user.name : '朋友';
  return [
    `【一起記】${me}邀請你加入群組「${l.name}」，一起記帳、即時同步：`,
    inviteUrl(l.inviteCode),
    '',
    '📖 怎麼加入：',
    '1. 點上面的連結（會用手機的瀏覽器開啟，不用下載 App）',
    '2. 用 Google 帳號登入',
    '3. 按「加入群組」，再選名單裡哪一位是你（沒有就選「我是新成員」）',
    '',
    '之後大家記的帳都會自動同步，不用再傳連結 👍',
  ].join('\n');
}

async function sendGroupInviteEmail(gid, email) {
  const l = Q.ledger(gid);
  await CLOUD.backend.update(`groups/${gid}`, { invitedEmails: { __union: [email] } });
  commitRemote({ ledgers: D.ledgers.map((x) => (x.id === gid ? { ...x, invitedEmails: [...new Set([...(x.invitedEmails || []), email])] } : x)) });
  return l;
}
async function cancelGroupInviteEmail(gid, email) {
  await CLOUD.backend.update(`groups/${gid}`, { invitedEmails: { __remove: [email] } });
  commitRemote({ ledgers: D.ledgers.map((x) => (x.id === gid ? { ...x, invitedEmails: (x.invitedEmails || []).filter((e) => e !== email) } : x)) });
}

/** 用邀請連結加入 */
async function joinWithCode(code, gid) {
  CLOUD.pendingClaim = gid;
  await CLOUD.backend.update(`groups/${gid}`, { memberUids: { __union: [CLOUD.user.uid] }, joinCode: code });
}
/** 接受 Gmail 邀請 */
async function acceptEmailInvite(gid) {
  CLOUD.pendingClaim = gid;
  await CLOUD.backend.update(`groups/${gid}`, { memberUids: { __union: [CLOUD.user.uid] }, invitedEmails: { __remove: [CLOUD.user.email] } });
}
async function declineEmailInvite(gid) {
  await CLOUD.backend.update(`groups/${gid}`, { invitedEmails: { __remove: [CLOUD.user.email] } });
  CLOUD.invites = CLOUD.invites.filter((i) => i.gid !== gid);
}

/** 退出群組（群組和帳目會留給其他人） */
async function leaveGroup(gid) {
  const l = Q.ledger(gid);
  const myUid = CLOUD.user.uid;
  const others = (l.memberUids || []).filter((u) => u !== myUid);
  const patch = { memberUids: { __remove: [myUid] } };
  if (l.ownerUid === myUid && others.length) patch.ownerUid = others[0]; // 把管理者交給下一位
  flush();
  await CLOUD.backend.update(`groups/${gid}`, patch);
  forgetGroup(gid);
}

/** 刪除群組（只有建立者可以）：帳目、還款、邀請連結一起刪 */
async function deleteGroup(gid) {
  const l = Q.ledger(gid);
  const B = CLOUD.backend;
  const paths = [];
  for (const m of [SYNC.exp, SYNC.set]) for (const [, k] of m) if (k.path.startsWith(`groups/${gid}/`)) paths.push(k.path);
  forgetGroup(gid);
  await Promise.all(paths.map((p) => B.del(p)));
  if (l && l.inviteCode) await B.del(`invites/${l.inviteCode}`).catch(() => {});
  await B.del(`groups/${gid}`);
}

/** 從群組移除已加入的人（把他的 Google 帳號拿掉） */
function removeGroupUids(gid, uids) {
  if (!uids.length) return;
  write(() => CLOUD.backend.update(`groups/${gid}`, { memberUids: { __remove: uids } }), 'removeMember');
  commitRemote({ ledgers: D.ledgers.map((x) => (x.id === gid ? { ...x, memberUids: (x.memberUids || []).filter((u) => !uids.includes(u)) } : x)) });
}

/* 加入後：選「名單裡哪一位是我」 */
function openClaim(gid) {
  const l = Q.ledger(gid);
  if (!l) return;
  if (Q.me(l) && (Q.member(Q.me(l)) || {}).uid === CLOUD.user.uid) return; // 已經是成員
  openSheet({ type: 'claim', gid });
  go({ name: 'ledger', id: gid, tab: 'list' });
}

SHEETS.claim = () => {
  const l = Q.ledger(UI.sheet.gid);
  if (!l) return '';
  const free = l.memberIds.map(Q.member).filter((m) => m && !m.uid && !m.archived);
  return viewSheet({
    title: `歡迎加入「${l.name}」`,
    body: html`<div class="stack loose">
      <p>名單裡哪一位是你？選了之後，帳本會顯示「你」要付或拿回多少。</p>
      ${
        free.length
          ? html`<div class="stack">${free.map(
              (m) => html`<button class="btn block" style="justify-content:flex-start" data-act="cl_pick" data-id="${m.id}">${avatar(m, 30)} 我是「${m.name}」</button>`,
            )}</div>`
          : ''
      }
      <button class="btn primary block" data-act="cl_new">${icon('userPlus', 20)} 我是新成員（用「${Q.name(D.settings.meId)}」加入）</button>
    </div>`,
  });
};
ACT.cl_pick = (d) => {
  A.updateMember(d.id, { uid: CLOUD.user.uid });
  closeSheet();
  toast(`已加入，你是「${Q.name(d.id)}」`);
};
ACT.cl_new = () => {
  const l = Q.ledger(UI.sheet.gid);
  const meId = D.settings.meId;
  if (l && !l.memberIds.includes(meId)) A.updateLedger(l.id, { memberIds: [...l.memberIds, meId] });
  closeSheet();
  toast('已加入群組');
};

/* ---------------- 加入群組頁（#/join/邀請碼） ---------------- */

function viewJoinPage(code) {
  const j = UI.join && UI.join.code === code ? UI.join : (UI.join = { code, status: 'loading' });
  if (j.status === 'loading' && !j.started) {
    j.started = true;
    CLOUD.backend
      .get('invites/' + code)
      .then((inv) => {
        if (!inv) Object.assign(j, { status: 'error', msg: '這個邀請連結無效，可能已經被刪除。請朋友重新傳一次。' });
        else if (Q.ledger(inv.gid)) {
          UI.join = null;
          go({ name: 'ledger', id: inv.gid, tab: 'list' });
          return;
        } else Object.assign(j, { status: 'ok', inv });
        rerender();
      })
      .catch((e) => {
        Object.assign(j, { status: 'error', msg: '讀取邀請失敗：' + (e.message || e) });
        rerender();
      });
  }
  const body =
    j.status === 'loading'
      ? html`<p class="muted center">讀取邀請中…</p>`
      : j.status === 'error'
        ? html`<div class="notice warn">${j.msg}</div>`
        : html`<div class="card stack loose center" style="align-items:center">
            <div style="font-size:3rem">👋</div>
            <p><b>${j.inv.byName || '朋友'}</b> 邀請你加入</p>
            <h2>「${j.inv.name}」</h2>
            <p class="small muted">加入後，大家在這個群組記的帳會即時同步到每個人的手機。</p>
            <button class="btn primary lg block" data-act="jn_join" ${j.busy ? 'disabled' : ''}>${j.busy ? '加入中…' : '加入群組'}</button>
          </div>`;
  return html`<div class="page-head"><h1>加入群組</h1></div>${body}
    <div class="center mt"><button class="btn ghost sm" data-act="go" data-route="home">先不要，回首頁</button></div>`;
}
ACT.jn_join = () => {
  const j = UI.join;
  j.busy = true;
  joinWithCode(j.code, j.inv.gid)
    .then(() => {
      UI.join = null;
      toast(`已加入「${j.inv.name}」`);
    })
    .catch((e) => {
      j.busy = false;
      CLOUD.pendingClaim = null;
      syncError(e, 'join');
      rerender();
    });
};

/* ---------------- 登入畫面 ---------------- */

const inAppBrowser = () => /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(navigator.userAgent);

function viewGate() {
  const p = CLOUD.phase;
  const joining = UI.route && UI.route.name === 'join';
  let body;
  if (p === 'boot' || p === 'loading') {
    body = html`<div class="gate-spin" aria-hidden="true"></div><p class="muted">${p === 'loading' ? '正在同步你的資料…' : '載入中…'}</p>`;
  } else if (p === 'setup') {
    body = html`<div class="notice warn">這個網站還沒設定 Firebase，所以無法登入。<br>網站管理者：請依照 README 的「設定 Firebase」步驟，把設定貼到 firebase-config.js。</div>`;
  } else if (p === 'error') {
    body = html`<div class="notice warn">${CLOUD.error}</div><div class="row"><button class="btn" data-act="gate_retry">重試</button><button class="btn ghost" data-act="signOut">登出</button></div>`;
  } else {
    body = html`
      <p class="gate-tag">${joining ? '朋友邀請你加入群組！先用 Google 帳號登入 👇' : '個人記帳 × 朋友分帳'}</p>
      <ul class="gate-points">
        <li>📒 每天的收入、支出、預算，一目了然</li>
        <li>👥 和室友、旅伴開群組，帳目即時同步</li>
        <li>☁️ 換手機、用電腦，登入就回來了</li>
      </ul>
      ${inAppBrowser() ? html`<div class="notice warn small">你正在 App 的內建瀏覽器裡，Google 不允許在這裡登入。請點右上角「⋯」→「用預設瀏覽器開啟」。</div>` : ''}
      <button class="btn google-btn lg block" data-act="signIn" ${UI.signingIn ? 'disabled' : ''}>${raw(GOOGLE_G)} ${UI.signingIn ? '登入中…' : '使用 Google 帳號登入'}</button>
      ${cloudMode() === 'mock' ? html`<p class="tiny muted center">🧪 測試模式：資料存在這台電腦的瀏覽器裡，登入是模擬的。</p>` : ''}
      <p class="tiny muted center">登入只用來辨識你是誰；資料只有你和你加入的群組成員看得到。</p>`;
  }
  return html`<div class="gate"><div class="gate-card">
    <img src="icon.svg" width="72" height="72" alt="">
    <h1>一起記</h1>
    ${body}
  </div></div>`;
}

const GOOGLE_G =
  '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

ACT.signIn = () => {
  UI.signingIn = true;
  CLOUD.backend
    .signIn()
    .catch((e) => {
      if (e && e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') toast('登入失敗：' + (e.message || e.code || e), { ms: 6000 });
    })
    .finally(() => {
      UI.signingIn = false;
      rerender();
    });
};
ACT.signOut = () => {
  if (CLOUD.phase === 'ready' && !confirm('確定要登出嗎？資料都存在雲端，下次登入就會回來。')) return SKIP;
  flush();
  CLOUD.backend.signOut();
};
ACT.gate_retry = () => CLOUD.user && startSession(CLOUD.user);

/* ---------------- 啟動 ---------------- */

async function cloudBoot() {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';
  const hasConfig = typeof FIREBASE_CONFIG !== 'undefined' && FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey;
  if (!hasConfig && !local) {
    CLOUD.phase = 'setup';
    render();
    return;
  }
  CLOUD.backend = hasConfig && !/[?&]mock=1/.test(location.search) ? firebaseBackend() : mockBackend();
  try {
    await CLOUD.backend.init();
  } catch (e) {
    CLOUD.phase = 'error';
    CLOUD.error = '無法載入登入元件，請確認網路連線後重新整理。';
    render();
    return;
  }
  CLOUD.backend.onAuth((user) => {
    if (user) {
      if (!CLOUD.user || CLOUD.user.uid !== user.uid) startSession(user);
    } else {
      resetSync();
      CLOUD.user = null;
      CLOUD.phase = 'signedOut';
      D = defaultData();
      closeSheet();
      render();
    }
  });
}

window.addEventListener('online', () => {
  CLOUD.online = true;
  if (CLOUD.phase === 'ready') toast('已連上網路，資料同步中');
});
window.addEventListener('offline', () => {
  CLOUD.online = false;
  if (CLOUD.phase === 'ready') toast('目前離線：可以照常記帳，連上網路後會自動同步', { ms: 5000 });
});
