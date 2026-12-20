// Lambda 用の実行テストとサムネイル撮影（test/runtime/run.mjs と同じ操作をヘッドレス Chromium で行う）。
// 違い：Chromium は @sparticuz/chromium の新しい版（実機の Chrome 84 より新しい）。
//       古い Chrome で動かない書き方は静的検証（lib/validate.mjs）で弾いている。
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(here, "web");
const W = 1920, H = 540;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// /arts/<id>/ はテスト対象（メモリ上）、それ以外は同梱の web/ から返す
function serve(id, files) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const pre = `/arts/${id}/`;
      if (p.startsWith(pre) && files[p.slice(pre.length)] !== undefined) {
        res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" });
        res.end(files[p.slice(pre.length)]);
        return;
      }
      const f = path.join(WEB, p);
      if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

export async function runtimeTest(id, code, meta) {
  const srv = await serve(id, { "sketch.js": code, "meta.json": JSON.stringify(meta) });
  const base = `http://127.0.0.1:${srv.address().port}`;
  // Lambda の Chromium は1プロセスで動くので、重い作品のあとは新しいページを開けなくなることがある。
  // 操作テスト・別サイズ・サムネイルは、それぞれ新しく起動したブラウザで行う
  const launch = async () => puppeteer.launch({
    args: [...chromium.args, "--autoplay-policy=no-user-gesture-required"],
    executablePath: await chromium.executablePath(),
    headless: "shell",
  });
  let browser = await launch();
  const version = await browser.version();
  const started = Date.now();
  const errors = [];
  let stalled = null, step = "load", failedAt = null, thumb = null, diag = null;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, hasTouch: true });
    page.on("pageerror", (e) => errors.push(`[${step}] ` + String((e && e.message) || e).split("\n")[0]));
    page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
    await page.evaluateOnNewDocument(() => { window.__stacks = []; window.addEventListener("error", (ev) => { if (ev.error && ev.error.stack) window.__stacks.push(String(ev.error.stack).slice(0, 400)); }); });
    const cdp = await page.createCDPSession();
    const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 10, radiusY: 10, force: 1 })) });
    const frames = () => page.evaluate(() => window.frameCount || 0);
    const check = async (label, ms) => {
      // Lambda の CPU は遅い（作り直しに数秒かかる作品がある）ので、進まなければ最長 8 秒まで待ってから「止まった」と判定する
      const f0 = await frames(); await sleep(ms); let f1 = await frames();
      for (let w = 0; f1 <= f0 && w < 8000; w += 500) { await sleep(500); f1 = await frames(); }
      if (f1 <= f0 && !stalled) {
        stalled = `${label}: frameCount が ${f0} から 8 秒以上進まない`;
        diag = await page.evaluate(() => ({ looping: typeof isLooping === "function" ? isLooping() : null, hidden: document.hidden,
          w: window.innerWidth, h: window.innerHeight, stacks: (window.__stacks || []).slice(0, 2), err: ((document.getElementById("err") || {}).textContent || "").slice(0, 300) })).catch((e) => String(e));
      }
      if (errors.length && !failedAt) failedAt = label;
    };

    await page.goto(`${base}/player.html?src=arts/${id}&seed=12345`, { waitUntil: "load", timeout: 30000 });
    await check("起動", 2500);
    step = "1本指タッチ";
    const cx = W * 0.3, cy = H * 0.5;
    await touch("touchStart", [{ x: cx, y: cy, id: 1 }]);
    await check("1本指タッチ", 600);
    step = "ドラッグ";
    for (let i = 1; i <= 25; i++) { await touch("touchMove", [{ x: cx + i * 30, y: cy + Math.sin(i / 3) * 120, id: 1 }]); await sleep(16); }
    step = "離す";
    await touch("touchEnd", []);
    await check("離した後", 1500);
    step = "複数本指";
    const pts = [1, 2, 3, 4, 5].map((k) => ({ x: W * k / 6, y: H * (k % 2 ? 0.3 : 0.7), id: 10 + k }));
    await touch("touchStart", pts.slice(0, 1));
    await touch("touchStart", pts.slice(0, 3));
    await touch("touchStart", pts);
    for (let i = 0; i < 15; i++) { await touch("touchMove", pts.map((p) => ({ ...p, x: p.x + i * 8, y: p.y - i * 5 }))); await sleep(16); }
    await touch("touchEnd", pts.slice(2).map((p) => ({ ...p, x: p.x + 112, y: p.y - 70 })));
    await sleep(100);
    await touch("touchEnd", []);
    await check("複数本指の後", 1200);
    step = "画面端タッチ";
    for (const [x, y] of [[0, 0], [W - 1, H - 1], [W - 1, 0], [0, H - 1]]) { await touch("touchStart", [{ x, y, id: 30 }]); await sleep(50); await touch("touchEnd", []); }
    await check("画面端", 500);
    step = "連打";
    for (let i = 0; i < 20; i++) { await touch("touchStart", [{ x: 200 + i * 80, y: 100 + (i % 4) * 100, id: 40 + i }]); await touch("touchEnd", []); }
    await check("連打", 800);
    step = "マウス";
    await page.mouse.move(800, 200); await page.mouse.down();
    for (let i = 0; i < 10; i++) { await page.mouse.move(800 + i * 40, 200 + i * 20); await sleep(16); }
    await page.mouse.up();
    await check("マウス", 800);
    step = "パラメータ";
    for (const which of ["min", "max", "default"]) {
      await page.evaluate((params, which) => {
        for (const p of params) {
          if (p.type === "number") window.PARAMS[p.key] = which === "default" ? Number(p.default) : Number(p[which]);
          else if (p.type === "boolean") window.PARAMS[p.key] = which === "max";
        }
      }, meta.params || [], which);
      await touch("touchStart", [{ x: W / 2, y: H / 2, id: 60 }]); await sleep(200); await touch("touchEnd", []);
      await check(`パラメータ${which}`, 800);
    }
    step = "リサイズ";
    // Lambda の Chromium は、ページによっては表示中に画面サイズを変えると描画（requestAnimationFrame）が止まり、
    // そのあとの操作もタイムアウトする（実機・手元の Chromium では起きない）。そこで
    //   1) サイズは変えずに resize イベントだけ送り、windowResized() の処理が落ちないかを見る
    //   2) 別のサイズ（1872×460）で開き直して、そのサイズでも動くかを見る
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await check("リサイズ", 600);
    const errBox = await page.evaluate(() => (document.getElementById("err") || {}).textContent || "");
    if (errBox.trim()) errors.push("画面のエラー表示: " + errBox.trim().slice(0, 200));
    await page.close();

    if (!errors.length && !stalled) {
      step = "別サイズ";
      await browser.close().catch(() => {});
      browser = await launch();
      const p2 = await browser.newPage();
      await p2.setViewport({ width: 1872, height: 460, hasTouch: true });
      p2.on("pageerror", (e) => errors.push(`[別サイズ] ` + String((e && e.message) || e).split("\n")[0]));
      await p2.goto(`${base}/player.html?src=arts/${id}&seed=777`, { waitUntil: "load", timeout: 30000 });
      await sleep(2500);
      const g0 = await p2.evaluate(() => window.frameCount || 0);
      let g1 = g0;
      for (let w = 0; g1 <= g0 && w < 8000; w += 500) { await sleep(500); g1 = await p2.evaluate(() => window.frameCount || 0); }
      if (g1 <= g0) stalled = `別サイズ（1872×460）: frameCount が ${g0} から進まない`;
      if (errors.length && !failedAt) failedAt = "別サイズ";
      await p2.close();
    }

    // サムネイル（480×135、5 秒描かせてから）
    if (!errors.length && !stalled) {
      step = "サムネイル";
      await browser.close().catch(() => {});
      browser = await launch();
      const tp = await browser.newPage();
      await tp.setViewport({ width: W, height: H, deviceScaleFactor: 0.25 });
      await tp.goto(`${base}/player.html?src=arts/${id}&seed=12345`, { waitUntil: "load", timeout: 30000 });
      await tp.addStyleTag({ content: "#gear,#err,#fps{display:none!important}" });
      await sleep(5000);
      thumb = Buffer.from(await tp.screenshot({ type: "jpeg", quality: 82 }));
      await tp.close();
    }
  } catch (e) {
    errors.push(`テスト中断(${step}): ${String((e && e.message) || e).split("\n")[0]}`);
  } finally {
    await browser.close().catch(() => {});
    srv.close();
  }
  const uniq = [...new Set(errors)];
  return { ok: uniq.length === 0 && !stalled && !!thumb, errors: uniq, stalled, diag, failedAt, thumb, browser: version, seconds: (Date.now() - started) / 1000 };
}
