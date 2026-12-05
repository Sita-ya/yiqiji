/* 一起記 — 離線快取。更新網站檔案後，把 VERSION 加 1，使用者重開就會拿到新版。 */
const VERSION = 'yiqiji-v11';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'firebase-config.js', 'core.js', 'store.js', 'view.js', 'cloud.js', 'personal.js', 'pages.js', 'expense.js', 'settings.js', 'help.js', 'onboard.js', 'app.js',
  'icon.svg', 'icon-192.png', 'icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 頁面與自家檔案：先連網，失敗才用快取
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('index.html'))),
    );
    return;
  }
  // Google 字體、Firebase 程式庫：先用快取（沒網路也打得開）；雲端資料本身不經過這裡
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com') || (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
  }
});
