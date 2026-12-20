// p5.js のグローバル名（関数・定数）を一覧にして eval/lib/p5-globals.json に書き出す。
// 作品がこれらと同じ名前のトップレベル関数・変数を定義すると p5 本体を壊すため、検証で弾く。
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
const here = path.dirname(fileURLToPath(import.meta.url));
const p5src = fs.readFileSync(path.resolve(here, '../../web/vendor/p5.min.js'), 'utf8');
const browser = await puppeteer.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
await page.addScriptTag({ content: p5src });
const names = await page.evaluate(() => {
  const out = new Set();
  for (let o = p5.prototype; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) Object.getOwnPropertyNames(o).forEach((n) => out.add(n));
  return [...out].filter((n) => /^[A-Za-z][A-Za-z0-9_]*$/.test(n) && n !== 'constructor').sort();
});
await browser.close();
const user = ['setup', 'draw', 'preload', 'windowResized', 'touchStarted', 'touchMoved', 'touchEnded', 'mousePressed', 'mouseDragged',
  'mouseReleased', 'mouseMoved', 'mouseClicked', 'mouseWheel', 'doubleClicked', 'keyPressed', 'keyReleased', 'keyTyped', 'deviceMoved', 'deviceTurned', 'deviceShaken'];
const list = names.filter((n) => !user.includes(n));
fs.writeFileSync(path.resolve(here, '../../eval/lib/p5-globals.json'), JSON.stringify(list));
console.log(list.length, 'names; includes split:', list.includes('split'));
