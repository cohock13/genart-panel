// 作品のランタイムテスト（結合テスト）
// 実機 (Chrome 84) と同世代の Chromium で player.html を開き、
// 起動 → 放置 → タッチ(1本/複数本/ドラッグ/離す) → マウス → パラメータ最小/最大 → 別シード
// の順に操作して、例外・描画停止がないかを確認する。
//
// 使い方: node test/runtime/run.mjs [id ...]   (省略時は web/trial/index.json の全作品)
//         環境変数 ART_DIR=arts で web/arts/ を対象にする
// 終了コード: 失敗が1件でもあれば 1
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(here, '../../web');
const ART_DIR = process.env.ART_DIR || 'trial';
const W = 1920, H = 540;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.join(WEB, decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!p.startsWith(WEB) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
      fs.createReadStream(p).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function touch(cdp, type, points) {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 10, radiusY: 10, force: 1 })),
  });
}

async function frames(page) { return page.evaluate(() => (window.frameCount || 0)); }

async function testOne(browser, base, id) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(`[${step}] ` + String(e.message || e).split('\n')[0]); });
  await page.evaluateOnNewDocument(() => {
    window.__stacks = [];
    window.addEventListener('error', (ev) => { if (ev.error && ev.error.stack) window.__stacks.push(ev.error.stack); });
  });
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  const steps = [];
  let step = 'load';
  const mark = (s) => { step = s; steps.push(s); };
  const cdp = await page.target().createCDPSession();
  const started = Date.now();
  let stalled = null;

  async function check(label, ms) {
    const f0 = await frames(page);
    await sleep(ms);
    const f1 = await frames(page);
    if (f1 <= f0 && !stalled) stalled = `${label}: frameCount が ${f0} から進まない`;
    if (errors.length && !errors.step) errors.step = label;
  }

  try {
    mark('load');
    await page.goto(`${base}/player.html?src=${ART_DIR}/${id}&seed=12345`, { waitUntil: 'load', timeout: 20000 });
    await check('起動', 2500);

    mark('1本指タッチ');
    const cx = W * 0.3, cy = H * 0.5;
    await touch(cdp, 'touchStart', [{ x: cx, y: cy, id: 1 }]);
    await check('1本指タッチ', 600);
    mark('ドラッグ');
    for (let i = 1; i <= 25; i++) {
      await touch(cdp, 'touchMove', [{ x: cx + i * 30, y: cy + Math.sin(i / 3) * 120, id: 1 }]);
      await sleep(16);
    }
    mark('離す');
    await touch(cdp, 'touchEnd', []);
    await check('離した後', 1500);

    mark('複数本指');
    const pts = [1, 2, 3, 4, 5].map((k) => ({ x: W * k / 6, y: H * (k % 2 ? 0.3 : 0.7), id: 10 + k }));
    await touch(cdp, 'touchStart', pts.slice(0, 1));
    await touch(cdp, 'touchStart', pts.slice(0, 3));
    await touch(cdp, 'touchStart', pts);
    for (let i = 0; i < 15; i++) {
      await touch(cdp, 'touchMove', pts.map((p) => ({ ...p, x: p.x + i * 8, y: p.y - i * 5 })));
      await sleep(16);
    }
    await touch(cdp, 'touchEnd', pts.slice(2).map((p) => ({ ...p, x: p.x + 112, y: p.y - 70 })));
    await sleep(100);
    await touch(cdp, 'touchEnd', []);
    await check('複数本指の後', 1200);

    mark('画面端タッチ');
    for (const [x, y] of [[0, 0], [W - 1, H - 1], [W - 1, 0], [0, H - 1]]) {
      await touch(cdp, 'touchStart', [{ x, y, id: 30 }]);
      await sleep(50);
      await touch(cdp, 'touchEnd', []);
    }
    await check('画面端', 500);

    mark('連打');
    for (let i = 0; i < 20; i++) {
      await touch(cdp, 'touchStart', [{ x: 200 + i * 80, y: 100 + (i % 4) * 100, id: 40 + i }]);
      await touch(cdp, 'touchEnd', []);
    }
    await check('連打', 800);

    mark('マウス');
    await page.mouse.move(800, 200);
    await page.mouse.down();
    for (let i = 0; i < 10; i++) { await page.mouse.move(800 + i * 40, 200 + i * 20); await sleep(16); }
    await page.mouse.up();
    await check('マウス', 800);

    mark('パラメータ最小/最大');
    const meta = JSON.parse(fs.readFileSync(path.join(WEB, ART_DIR, id, 'meta.json'), 'utf8'));
    for (const which of ['min', 'max', 'default']) {
      await page.evaluate((params, which) => {
        for (const p of params) {
          if (p.type === 'number') window.PARAMS[p.key] = which === 'default' ? Number(p.default) : Number(p[which]);
          else if (p.type === 'boolean') window.PARAMS[p.key] = which === 'max';
        }
      }, meta.params || [], which);
      await touch(cdp, 'touchStart', [{ x: W / 2, y: H / 2, id: 60 }]);
      await sleep(200);
      await touch(cdp, 'touchEnd', []);
      await check(`パラメータ${which}`, 800);
    }

    mark('リサイズ');
    await page.setViewport({ width: 1872, height: 460, hasTouch: true });
    await check('リサイズ', 600);
  } catch (e) {
    errors.push(`テスト中断(${step}): ${String(e.message || e).split('\n')[0]}`);
  }
  const errBox = await page.evaluate(() => (document.getElementById('err') || {}).textContent || '').catch(() => '');
  if (errBox.trim()) errors.push('画面のエラー表示: ' + errBox.trim().slice(0, 200));
  const stacks = await page.evaluate(() => window.__stacks || []).catch(() => []);
  if (process.env.STACK && stacks.length) console.log(stacks.slice(0, 2).join('\n---\n'));
  await page.close();
  const uniq = [...new Set(errors)];
  return { id, ok: uniq.length === 0 && !stalled, errors: uniq, stalled, failedAt: errors.step || null, seconds: (Date.now() - started) / 1000 };
}

async function main() {
  let ids = process.argv.slice(2);
  if (!ids.length) {
    const idx = JSON.parse(fs.readFileSync(path.join(WEB, ART_DIR, 'index.json'), 'utf8'));
    ids = idx.map((e) => e.id);
  }
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await puppeteer.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  console.log('browser:', await browser.version());
  const results = [];
  for (const id of ids) {
    const r = await testOne(browser, base, id);
    results.push(r);
    console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${id}${r.ok ? '' : `\n     at ${r.failedAt || '-'}: ${[...r.errors, r.stalled].filter(Boolean).join(' | ')}`}`);
  }
  await browser.close();
  srv.close();
  fs.writeFileSync(path.join(here, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} passed`);
  process.exit(bad ? 1 : 0);
}

main();
