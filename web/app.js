// GenArt Panel 本体（ES5。実機は Chrome 84 WebView）
// 仕様は docs/design.md §0.1。
//   表示モード：今日の1作 / ランダム / お気に入りシャッフル / 固定
//   表示のしかた：一時表示（触れると5分だけ表示、既定）/ 常に表示
//   入れ替え：1秒で暗転 → 次の作品 → 左下にタイトルを5秒
// 作品は player.html?embed=1 を iframe で表示し、作品を替えるたびに iframe を作り直す（メモリ解放のため）。
// デバッグ用 URL パラメータ：?fast=1（1分を4秒に縮める）、?now=2026-12-13T06:00:05%2B09:00（時計をずらす）
(function () {
  'use strict';

  var q = new URLSearchParams(location.search);
  var FAST = q.get('fast') === '1';
  var nowOffset = 0;
  if (q.get('now')) { var t0 = new Date(q.get('now')).getTime(); if (!isNaN(t0)) nowOffset = t0 - Date.now(); }
  function now() { return Date.now() + nowOffset; }

  var MINUTE = FAST ? 4000 : 60000;
  var AWAKE_MS = 5 * MINUTE;     // 一時表示：触れてから消えるまで
  var ROTATE_MS = 5 * MINUTE;    // ランダム／お気に入り：入れ替えの間隔
  var POLL_MS = 5 * MINUTE;      // manifest.json の再取得
  var FADE_MS = 350;             // 暗転・明転の時間（index.html の #cover の transition と合わせる）
  var TITLE_MS = 5000;
  var READY_TIMEOUT_MS = 8000;   // 作品が準備完了を知らせなくても、この時間で黒幕を上げる
  var MODES = [['today', '今日の1作'], ['random', 'ランダム'], ['fav', 'お気に入り'], ['fixed', '固定']];

  // ---------- 保存（端末の localStorage） ----------
  function load(key, def) {
    try { var v = localStorage.getItem('ga.' + key); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
  }
  function save(key, val) { try { localStorage.setItem('ga.' + key, JSON.stringify(val)); } catch (e) {} }

  var settings = load('settings', null) || { mode: 'today', display: 'temp', fixedId: null };
  var manifest = load('manifest', null);
  var favs = load('favs', null);        // お気に入り（サーバー保存は Phase 3 の API で。今は端末に保存）
  var seen = load('seen', null);        // 一度でも表示した作品（ランダムで新作を先に出すため）
  var bags = load('bags', { random: [], fav: [] });  // シャッフルの残り
  var broken = load('broken', []);      // この端末で動かなかった作品（自動の巡回では出さない）

  // ---------- 画面の部品 ----------
  var $ = function (id) { return document.getElementById(id); };
  var cover = $('cover'), sleepEl = $('sleep'), msgEl = $('msg'), titleEl = $('title');
  var gear = $('gear'), panel = $('panel'), picker = $('picker');

  // ---------- 状態 ----------
  var current = null;        // 表示中（消灯中は次に点けたとき出す）の作品 ID
  var frame = null;          // 作品の iframe
  var frameWin = null;       // 準備完了した作品の window
  var frameMeta = null;      // 作品の meta.json
  var frameErrors = [];
  var showToken = 0;
  var shownAt = now();
  var backStack = [];
  var asleep = false;
  var awakeUntil = now() + AWAKE_MS;
  var lastTodayId = null;
  var titleTimer = null, revealTimer = null;
  var startedAt = Date.now();

  // ---------- 作品の一覧 ----------
  function ts(it) { return new Date(it.showFrom || it.createdAt).getTime(); }
  function findItem(id) {
    var h = (manifest && manifest.history) || [];
    for (var i = 0; i < h.length; i++) if (h[i].id === id) return h[i];
    return null;
  }
  // 公開済み（showFrom を過ぎた）作品を新しい順に
  function items() {
    var t = now();
    return ((manifest && manifest.history) || []).filter(function (it) {
      return it.status !== 'broken' && ts(it) <= t;
    }).sort(function (a, b) { return ts(b) - ts(a); });
  }
  function ids(list) { return list.map(function (it) { return it.id; }); }
  function todayId() { var l = items(); return l.length ? l[0].id : null; }
  function isFav(id) { return favs.indexOf(id) >= 0; }
  function autoPool(kind) {
    return ids(items()).filter(function (id) {
      return broken.indexOf(id) < 0 && (kind !== 'fav' || isFav(id));
    });
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  // シャッフル方式：一巡するまで同じ作品を出さない。ランダムでは、まだ表示していない新作を先に出す
  function nextFromBag(kind) {
    var pool = autoPool(kind);
    if (!pool.length) return null;
    if (kind === 'random') {
      for (var i = 0; i < pool.length; i++) if (seen.indexOf(pool[i]) < 0 && pool[i] !== current) return pool[i];
    }
    var bag = (bags[kind] || []).filter(function (id) { return pool.indexOf(id) >= 0 && id !== current; });
    if (!bag.length) {
      bag = shuffle(pool.filter(function (id) { return id !== current; }));
      if (!bag.length) bag = pool.slice();
    }
    var id = bag.shift();
    bags[kind] = bag;
    save('bags', bags);
    return id;
  }
  // モードに応じた作品。advance=true なら「次へ」（ランダム／お気に入りは次の作品）
  function pickForMode(advance) {
    var m = settings.mode;
    if (m === 'random' || m === 'fav') {
      var pool = autoPool(m);
      if (!pool.length) return todayId();
      if (!advance && current && pool.indexOf(current) >= 0) return current;
      return nextFromBag(m);
    }
    if (m === 'fixed' && settings.fixedId && findItem(settings.fixedId)) return settings.fixedId;
    return todayId();
  }
  // 一覧の順に隣の作品（今日の1作・固定での前へ／次へ）
  function neighbor(step) {
    var l = ids(items()).filter(function (id) { return broken.indexOf(id) < 0 || id === current; });
    if (!l.length) return null;
    var i = l.indexOf(current);
    return l[((i < 0 ? 0 : i + step) % l.length + l.length) % l.length];
  }
  function markSeen(id) {
    if (seen.indexOf(id) < 0) { seen.push(id); if (seen.length > 400) seen = seen.slice(-400); save('seen', seen); }
  }

  // ---------- 表示の切り替え ----------
  window.GenArtHost = {
    onReady: function (win, meta) {
      if (!frame || win !== frame.contentWindow) return;
      frameWin = win; frameMeta = meta;
      reveal(showToken);
    },
    onError: function (win, msg) {
      if (!frame || win !== frame.contentWindow) return;
      if (frameErrors.length < 5) frameErrors.push(msg);
      if (panel.classList.contains('open')) buildPanel();
    },
    onBroken: function (win, msg) {
      if (!frame || win !== frame.contentWindow) return;
      // 描画が続けて失敗する作品は、この端末では自動で出さない
      if (broken.indexOf(current) < 0) { broken.push(current); save('broken', broken); }
      var next = (settings.mode === 'random' || settings.mode === 'fav') ? nextFromBag(settings.mode) : neighbor(1);
      if (next && next !== current) show(next, 'broken');
    },
    onTouch: function () { bump(); if (window.GenArtFullscreen) GenArtFullscreen.enter(); },
  };

  var fadeTimer = null, oldPending = null, pend = null;
  function removeFrame(f) {
    if (!f) return;
    try { f.src = 'about:blank'; } catch (e) {}
    if (f.parentNode) f.parentNode.removeChild(f);
  }
  function destroyFrame() {
    if (frame) {
      try { frame.src = 'about:blank'; } catch (e) {}
      if (frame.parentNode) frame.parentNode.removeChild(frame);
    }
    frame = null; frameWin = null; frameMeta = null; frameErrors = [];
  }

  // why: 'auto' | 'user' | 'back' | 'reload' | 'broken' | 'wake'
  function show(id, why) {
    if (!id) { showMessage('表示できる作品がありません'); return; }
    hideMessage();
    if (current && current !== id && why !== 'back' && why !== 'reload') {
      backStack.push(current);
      if (backStack.length > 50) backStack.shift();
    }
    current = id;
    save('current', id);
    shownAt = now();
    markSeen(id);
    if (asleep) return;

    var token = ++showToken;
    hideTitle();
    cover.className = '';              // 暗転
    // 暗転と並行して次の作品を読み込む（黒幕の下）。前の作品は暗転し終わってから破棄する
    var old = frame;
    frame = null;
    destroyFrame();                    // 状態だけ片付ける（old は残す）
    if (fadeTimer) { clearTimeout(fadeTimer); removeFrame(oldPending); }
    oldPending = old;
    pend = { token: token, fadeDone: !old, ready: false };
    if (old) fadeTimer = setTimeout(function () { fadeTimer = null; removeFrame(old); oldPending = null; pend.fadeDone = true; if (pend.ready) reveal(pend.token); }, FADE_MS);
    frame = document.createElement('iframe');
    frame.id = 'art';
    frame.setAttribute('scrolling', 'no');
    var it = findItem(id);   // rev: 作品のファイルを差し替えたときの版番号（arts/ は長期キャッシュなので URL を変えて取り直す）
    frame.src = '/player.html?src=arts/' + encodeURIComponent(id) + '&embed=1' + (it && it.rev ? '&v=' + encodeURIComponent(it.rev) : '');
    document.body.insertBefore(frame, document.body.firstChild);
    clearTimeout(revealTimer);
    revealTimer = setTimeout(function () { reveal(token); }, READY_TIMEOUT_MS);
    if (panel.classList.contains('open')) buildPanel();
  }

  function reveal(token) {
    if (token !== showToken || asleep) return;
    if (pend && pend.token === token && !pend.fadeDone) { pend.ready = true; return; }   // 暗転が終わるのを待つ
    clearTimeout(revealTimer);
    // 作品の最初の数フレームを描かせてから明るくする
    setTimeout(function () {
      if (token !== showToken || asleep) return;
      cover.className = 'off';
      showTitle();
      if (panel.classList.contains('open')) buildPanel();
    }, 120);
  }

  function dateLabel(d) { return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function showTitle() {
    var it = findItem(current);
    var name = (frameMeta && frameMeta.title_ja) || (it && it.title) || '';
    if (!name) return;
    var sub = '';
    if (it) {
      var d = new Date(ts(it));
      sub = (current === todayId() ? '今日の作品 ・ ' : '') + dateLabel(d);
    }
    titleEl.querySelector('.sub').textContent = sub;
    titleEl.querySelector('.main').textContent = name;
    titleEl.className = 'on';
    clearTimeout(titleTimer);
    titleTimer = setTimeout(hideTitle, TITLE_MS);
  }
  function hideTitle() { clearTimeout(titleTimer); titleEl.className = ''; }
  function showMessage(t) { msgEl.textContent = t; msgEl.style.display = 'block'; cover.className = ''; }
  function hideMessage() { msgEl.style.display = 'none'; }

  // ---------- 一時表示（消灯と点灯） ----------
  function bump() { awakeUntil = now() + AWAKE_MS; }

  function goSleep() {
    if (asleep) return;
    asleep = true;
    showToken++;
    closePanel(); closePicker(); hideTitle();
    cover.className = '';                       // 暗くする
    setTimeout(function () {
      if (!asleep) return;
      destroyFrame();                           // 作品を破棄して描画を完全に止める
      if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
      removeFrame(oldPending); oldPending = null;
      sleepEl.style.display = 'block';
      releaseWakeLock();                        // スリープ設定のある端末なら、ここから画面が消える
    }, FADE_MS);
  }

  function wake() {
    if (!asleep) return;
    asleep = false;
    sleepEl.style.display = 'none';
    bump();
    requestWakeLock();
    if (window.GenArtFullscreen) GenArtFullscreen.enter();
    // 点けるたびに：ランダム／お気に入りは次の作品、今日の1作は最新、固定は選んだ作品
    show(pickForMode(true), 'wake');
  }
  function onSleepTouch(e) { e.preventDefault(); wake(); }
  sleepEl.addEventListener('touchstart', onSleepTouch, { passive: false });
  sleepEl.addEventListener('mousedown', onSleepTouch, false);

  // 本体（⚙・パネル・一覧）への操作も「触れた」に数える
  document.addEventListener('touchstart', bump, true);
  document.addEventListener('mousedown', bump, true);

  // ---------- 画面の点灯維持（Screen Wake Lock。Chrome 84 から） ----------
  var wakeLock = null;
  function requestWakeLock() {
    if (!navigator.wakeLock || wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (l) {
      wakeLock = l;
      l.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () {});
  }
  function releaseWakeLock() {
    if (wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && !asleep) requestWakeLock();
  });

  // ---------- 定期処理 ----------
  function tick() {
    var t = now();
    var tid = todayId();
    // 朝6時（showFrom）に新作が公開されたら、今日の1作は切り替える
    if (tid && tid !== lastTodayId) {
      var first = lastTodayId === null;
      lastTodayId = tid;
      if (!first && settings.mode === 'today' && !asleep) show(tid, 'auto');
    }
    if (asleep) return;
    if (settings.display === 'temp' && t > awakeUntil && !picker.classList.contains('open')) { goSleep(); return; }
    if ((settings.mode === 'random' || settings.mode === 'fav') && t - shownAt >= ROTATE_MS) {
      var next = nextFromBag(settings.mode);
      if (next && next !== current) show(next, 'auto'); else shownAt = t;
    }
  }
  setInterval(tick, 1000);

  // 毎日 4:00 にページを読み直す（WebView のメモリ対策）。消灯中か常に表示のときだけ
  setInterval(function () {
    var d = new Date(now());
    if (d.getHours() === 4 && d.getMinutes() === 0 && Date.now() - startedAt > 3600000 && (asleep || settings.display === 'always')) {
      location.reload();
    }
  }, 30000);

  // ---------- manifest.json ----------
  function applyManifest(m) {
    manifest = m;
    save('manifest', m);
    if (favs === null) { favs = (m.favorites || []).slice(); save('favs', favs); }
    if (seen === null) { seen = ids(items()); save('seen', seen); }  // 初回は公開済みの作品を既読にする（6時前の新作は未読のまま）
  }
  function fetchManifest() {
    return fetch('/manifest.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (m) { applyManifest(m); return true; }, function () { return false; });
  }
  setInterval(function () {
    fetchManifest().then(function () { if (panel.classList.contains('open')) buildPanel(); });
  }, POLL_MS);

  // ---------- ⚙パネル ----------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function button(label, onTap, cls) {
    var b = el('button', cls, label);
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onTap(b); }, false);
    return b;
  }
  var idleTimer = null, panelNote = '';
  function openPanel() { panelNote = ''; buildPanel(); panel.classList.add('open'); panel.setAttribute('aria-hidden', 'false'); resetIdle(); }
  function closePanel() { panel.classList.remove('open'); panel.setAttribute('aria-hidden', 'true'); clearTimeout(idleTimer); }
  function resetIdle() { clearTimeout(idleTimer); idleTimer = setTimeout(closePanel, 30000); }
  gear.addEventListener('click', function () { panel.classList.contains('open') ? closePanel() : openPanel(); }, false);
  ['touchstart', 'mousedown', 'touchmove'].forEach(function (ev) {
    panel.addEventListener(ev, resetIdle, false);
  });

  function setMode(m) {
    panelNote = '';
    if (m === 'fav' && !autoPool('fav').length) { panelNote = '★ を付けた作品がまだありません'; buildPanel(); return; }
    settings.mode = m;
    if (m === 'fixed') settings.fixedId = current;
    save('settings', settings);
    var id = pickForMode(m === 'random' || m === 'fav');
    if (id && id !== current) show(id, 'user'); else { shownAt = now(); buildPanel(); }
  }
  function step(dir) {
    var id;
    if (dir < 0) {
      id = backStack.pop();
      if (!id) id = neighbor(1);
    } else if (settings.mode === 'random' || settings.mode === 'fav') {
      id = nextFromBag(settings.mode);
    } else {
      id = neighbor(1);
    }
    if (!id || id === current) return;
    if (settings.mode === 'fixed') { settings.fixedId = id; save('settings', settings); }
    show(id, dir < 0 ? 'back' : 'user');
  }
  function toggleFav() {
    if (!current) return;
    var i = favs.indexOf(current);
    if (i >= 0) favs.splice(i, 1); else favs.push(current);
    save('favs', favs);
    buildPanel();
  }
  function setDisplay(d) {
    settings.display = d;
    save('settings', settings);
    bump();
    requestWakeLock();
    buildPanel();
  }

  function buildPanel() {
    panel.innerHTML = '';
    var it = findItem(current);
    var head = el('div', 'head');
    head.appendChild(el('div', 'ptitle', (frameMeta && frameMeta.title_ja) || (it && it.title) || '—'));
    var fav = current && isFav(current);
    head.appendChild(button(fav ? '★ お気に入り' : '☆ お気に入り', toggleFav, 'star' + (fav ? ' on' : '')));
    head.appendChild(button('✕', closePanel, 'close'));
    panel.appendChild(head);

    panel.appendChild(el('h3', '', '表示モード'));
    var r1 = el('div', 'row');
    MODES.forEach(function (m) {
      r1.appendChild(button(m[1], function () { setMode(m[0]); }, settings.mode === m[0] ? 'on' : ''));
    });
    panel.appendChild(r1);
    panel.appendChild(el('div', 'note', panelNote));
    var r2 = el('div', 'row');
    r2.appendChild(button('◀ 前へ', function () { step(-1); }));
    r2.appendChild(button('次へ ▶', function () { step(1); }));
    r2.appendChild(button('作品を選ぶ', openPicker));
    panel.appendChild(r2);

    panel.appendChild(el('h3', '', '表示のしかた'));
    var r3 = el('div', 'row');
    r3.appendChild(button('一時表示（触れると5分）', function () { setDisplay('temp'); }, settings.display === 'temp' ? 'on' : ''));
    r3.appendChild(button('常に表示', function () { setDisplay('always'); }, settings.display === 'always' ? 'on' : ''));
    panel.appendChild(r3);

    if (frameWin && frameWin.PARAMS && frameMeta && frameMeta.params && frameMeta.params.length) {
      panel.appendChild(el('h3', '', '作品のパラメータ'));
      frameMeta.params.forEach(function (p) { if (p.key in frameWin.PARAMS) panel.appendChild(paramControl(p)); });
      var rr = el('div', 'row');
      rr.appendChild(button('初期値に戻す', function () { show(current, 'reload'); }));
      panel.appendChild(rr);
    }

    panel.appendChild(el('h3', '', '作品情報'));
    var info = el('div', 'info');
    function line(k, v, cls) {
      if (!v) return;
      var d = el('div', cls);
      d.appendChild(el('b', '', k + '：'));
      d.appendChild(document.createTextNode(v));
      info.appendChild(d);
    }
    if (frameMeta) {
      line('説明', frameMeta.description_ja);
      line('タッチ', frameMeta.interaction_ja);
    }
    if (it) line('公開', dateLabel(new Date(ts(it))) + (current === todayId() ? '（今日の作品）' : ''));
    frameErrors.forEach(function (e) { line('エラー', e, 'err'); });
    var g = manifest && manifest.lastGeneration;
    if (g) {
      var gd = new Date(g.at);
      line('最終生成', (gd.getMonth() + 1) + '/' + gd.getDate() + ' ' + (g.ok ? '成功' : '失敗' + (g.reason ? '（' + g.reason + '）' : '')));
    }
    line('作品数', items().length + ' 点（★ ' + favs.length + '）');
    panel.appendChild(info);

    var r4 = el('div', 'row');
    r4.appendChild(button('全画面', function () { if (window.GenArtFullscreen) GenArtFullscreen.enter(); }));
    r4.appendChild(button('読み直す', function () { location.reload(); }));
    panel.appendChild(r4);
  }

  function paramControl(p) {
    var P = frameWin.PARAMS;
    var wrap = el('div', 'param');
    var lab = el('div', 'plabel');
    var val = el('span', 'pval');
    lab.appendChild(el('span', '', p.label || p.key));
    lab.appendChild(val);
    wrap.appendChild(lab);
    var cur = P[p.key];
    if (p.type === 'boolean') {
      var t = button(cur ? 'ON' : 'OFF', function (b) {
        P[p.key] = !P[p.key];
        b.textContent = P[p.key] ? 'ON' : 'OFF';
        b.className = P[p.key] ? 'on' : '';
      }, cur ? 'on' : '');
      t.style.width = '100%';
      wrap.appendChild(t);
    } else if (p.type === 'color') {
      var colors = [String(cur)].concat(frameMeta.palette || [], ['#ffffff', '#111111', '#e07a5f', '#3d7fc1', '#7bd389', '#ffd166'])
        .filter(function (c, i, a) { return /^#[0-9a-fA-F]{6}$/.test(c) && a.indexOf(c) === i; }).slice(0, 12);
      var sws = el('div', 'swatches');
      colors.forEach(function (c) {
        var b = button('', function () {
          P[p.key] = c; val.textContent = c;
          Array.prototype.forEach.call(sws.children, function (x) { x.className = 'sw'; });
          b.className = 'sw on';
        }, 'sw' + (c === cur ? ' on' : ''));
        b.style.background = c;
        sws.appendChild(b);
      });
      val.textContent = cur;
      wrap.appendChild(sws);
    } else {
      var r = document.createElement('input');
      r.type = 'range'; r.min = p.min; r.max = p.max; r.step = p.step || 'any'; r.value = cur;
      val.textContent = cur;
      r.addEventListener('input', function () {
        var v = Number(r.value);
        P[p.key] = v;
        val.textContent = Math.round(v * 1000) / 1000;
      }, false);
      wrap.appendChild(r);
    }
    return wrap;
  }

  // ---------- 作品を選ぶ（サムネイル一覧） ----------
  var pickerTab = 'all';
  var pickerDim = '';   // '' = 2D と 3D の両方、'2D'、'3D'
  function dimOf(it) { return it.renderer === 'three' ? '3D' : '2D'; }   // p5 → 2D、three.js → 3D
  function openPicker() {
    closePanel();
    buildPicker();
    picker.classList.add('open');
    picker.setAttribute('aria-hidden', 'false');
  }
  function closePicker() { picker.classList.remove('open'); picker.setAttribute('aria-hidden', 'true'); }
  function buildPicker() {
    picker.innerHTML = '';
    var all = items();
    var favItems = all.filter(function (it) { return isFav(it.id); });
    var bar = el('div', 'bar');
    bar.appendChild(el('div', 'h', '作品を選ぶ'));
    bar.appendChild(button('すべて（' + all.length + '）', function () { pickerTab = 'all'; buildPicker(); }, pickerTab === 'all' ? 'on' : ''));
    bar.appendChild(button('★ お気に入り（' + favItems.length + '）', function () { pickerTab = 'fav'; buildPicker(); }, pickerTab === 'fav' ? 'on' : ''));
    // 2D / 3D の絞り込み（もう一度押すと解除）
    var tabList = pickerTab === 'fav' ? favItems : all;
    bar.appendChild(el('div', 'sep'));
    ['2D', '3D'].forEach(function (d) {
      var n = tabList.filter(function (it) { return dimOf(it) === d; }).length;
      bar.appendChild(button(d + '（' + n + '）', function () { pickerDim = pickerDim === d ? '' : d; buildPicker(); }, pickerDim === d ? 'on' : ''));
    });
    bar.appendChild(el('div', 'sp'));
    bar.appendChild(button('✕ 閉じる', closePicker));
    picker.appendChild(bar);

    var grid = el('div', 'grid');
    var list = tabList.filter(function (it) { return !pickerDim || dimOf(it) === pickerDim; });
    if (!list.length) grid.appendChild(el('div', 'empty', pickerTab === 'fav' && !favItems.length ? '★ を付けた作品はまだありません。⚙パネルの「☆ お気に入り」で登録できます。' : '該当する作品がありません'));
    list.forEach(function (it) {
      var card = el('div', 'card' + (it.id === current ? ' cur' : ''));
      var im = el('div', 'im');
      var img = document.createElement('img');
      img.src = '/arts/' + encodeURIComponent(it.id) + '/thumb.jpg';
      img.alt = '';
      img.setAttribute('loading', 'lazy');
      im.appendChild(img);
      card.appendChild(im);
      if (isFav(it.id)) card.appendChild(el('div', 'fav', '★'));
      card.appendChild(el('div', 't', it.title || it.id));
      card.appendChild(el('div', 'dim', dimOf(it)));
      card.appendChild(el('div', 'd', dateLabel(new Date(ts(it))) + (it.id === todayId() ? '・今日の作品' : '')));
      card.addEventListener('click', function () {
        settings.mode = 'fixed';
        settings.fixedId = it.id;
        save('settings', settings);
        closePicker();
        if (it.id !== current) show(it.id, 'user'); else showTitle();
      }, false);
      grid.appendChild(card);
    });
    picker.appendChild(grid);
  }

  // ---------- 起動 ----------
  function start() {
    lastTodayId = todayId();
    var saved = load('current', null);
    current = saved && findItem(saved) ? saved : null;
    // 起動直後は「触れた」扱いで表示する（一時表示でも5分）
    var first = pickForMode(settings.mode === 'random' || settings.mode === 'fav');
    current = null;
    requestWakeLock();
    show(first, 'auto');
  }

  if (manifest) {
    applyManifest(manifest);
    start();
    fetchManifest();
  } else {
    showMessage('作品の一覧を読み込んでいます…');
    (function retry() {
      fetchManifest().then(function (ok) {
        if (ok) start();
        else { showMessage('作品の一覧を読み込めませんでした。30秒後にもう一度試します'); setTimeout(retry, 30000); }
      });
    })();
  }
})();
