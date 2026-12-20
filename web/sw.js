// ホーム画面に追加して全画面アプリとして起動するために必要な最小限の Service Worker。
// キャッシュはしない（すべてネットワークから取得する）ので、更新はすぐ反映される。
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) { e.respondWith(fetch(e.request)); });
