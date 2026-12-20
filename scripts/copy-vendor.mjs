// node_modules から配信用のライブラリを web/vendor/ にコピーする
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "web", "vendor");

const files = [
  ["node_modules/p5/lib/p5.min.js", "p5.min.js"],
  ["node_modules/lil-gui/dist/lil-gui.umd.min.js", "lil-gui.umd.min.js"],
  // WebGL テスト用：three.js 最新版（ES Modules、WebGL2 必須）と r160（UMD、WebGL1 も可）
  ["node_modules/three/build/three.module.js", "three-latest/three.module.js"],
  ["node_modules/three/build/three.core.js", "three-latest/three.core.js"],
  ["node_modules/three-r160/build/three.min.js", "three-r160/three.min.js"],
];
for (const [src, dst] of files) {
  const to = path.join(out, dst);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(root, src), to);
  console.log(`copied ${src} -> web/vendor/${dst}`);
}
