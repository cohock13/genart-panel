// 全画面表示の補助（ES5）。
// - ブラウザで開いたとき：画面を最初にタップすると全画面になる（ブラウザの仕様上、タップが必要）。
// - ホーム画面に追加したアプリから開いたとき：最初から全画面で起動する（app.webmanifest の display: fullscreen）。
(function () {
  // iframe の中（本体に埋め込まれた作品）では何もしない。全画面は本体が受け持つ
  if (window.top !== window) return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement) ||
      (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches);
  }

  function enter() {
    if (isFullscreen()) return;
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    var p = req.call(el, { navigationUI: 'hide' });
    if (p && p.then) {
      p.then(function () {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
      }).catch(function () {});
    }
  }

  // どこをタップしても全画面へ（全画面中は何もしない）
  document.addEventListener('touchend', enter, false);
  document.addEventListener('click', enter, false);

  window.GenArtFullscreen = { enter: enter, isFullscreen: isFullscreen };
})();
