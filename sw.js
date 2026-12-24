// 離線外殼：畫面檔案走「網路優先、失敗才用快取」，所以更新後不會卡在舊版。
// 首頁只快取 './'：Cloudflare Pages 會把 /index.html 轉址到 /，轉址過的回應不能拿來離線開頁。
// 資料請求（/api）用 POST 送出，不經過這裡的快取。
const CACHE = 'tent-shell-v15';
const SHELL = [
  './', './styles.css', './config.js', './core.js', './demo-seed.js', './app.js', './api.js', './ui.js', './icons.js',
  './views/home.js', './views/record.js', './views/incident.js', './views/misc.js', './views/camps.js', './views/find.js', './views/pick.js', './views/map.js', './roster.js', './data/roster.json', './data/terrain.json', './photos/terrain.webp', './vendor/htm-preact.js',
  './manifest.webmanifest', './icons/icon-192.png', './photos/stored-m.webp', './photos/stored-b.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./'))),
  );
});
