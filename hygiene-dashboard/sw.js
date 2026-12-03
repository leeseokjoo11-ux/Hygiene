/* 서비스 워커: 앱 화면은 캐시에서 바로 열고(백그라운드로 갱신), 데이터는 항상 최신을 먼저 시도 */
const CACHE = 'hygiene-pl-v2';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './vendor/d3.min.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // 데이터: 네트워크 우선, 오프라인이면 마지막으로 받은 데이터
  if (url.pathname.endsWith('/data.json')) {
    e.respondWith(
      fetch(req)
        .then(async (res) => {
          const type = res.headers.get('content-type') || '';
          if (res.ok && !type.includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('./data.json', copy));
            return res;
          }
          // 404·비밀번호 페이지 등 데이터가 아닌 응답이면 마지막으로 받은 데이터 사용
          return (await caches.match('./data.json')) || res;
        })
        .catch(async () => (await caches.match('./data.json')) || Response.error())
    );
    return;
  }

  // 화면 파일: 캐시 먼저 보여주고 뒤에서 새 버전 받아두기
  e.respondWith(
    caches.match(req, {ignoreSearch: true}).then((cached) => {
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => cached);
      return cached || fresh;
    })
  );
});
