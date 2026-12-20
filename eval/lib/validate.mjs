// 生成されたスケッチの静的検証（Chrome 84 で動くか・禁止事項がないか）
import * as acorn from "acorn";
import * as walk from "acorn-walk";
import fs from "node:fs";

const BANNED_IDENTIFIERS = ["WEBGL", "fetch", "XMLHttpRequest", "localStorage", "sessionStorage", "indexedDB",
  "eval", "loadImage", "loadFont", "loadSound", "loadJSON", "loadStrings", "loadTable", "createVideo",
  "createCapture", "alert", "structuredClone", "WebSocket"];
const BANNED_MEMBERS = ["replaceAll", "at", "hasOwn"];
const MAX_BYTES = 40 * 1024;
// p5 のグローバル名（test/runtime/p5-globals.mjs で生成）＋インスタンスに付くグローバル変数。
// 作品が同じ名前を定義すると p5 本体が壊れる（例：自作の split() で p5 の色処理が例外）
const P5_GLOBALS = new Set([
  ...JSON.parse(fs.readFileSync(new URL("./p5-globals.json", import.meta.url), "utf8")),
  "width", "height", "mouseX", "mouseY", "pmouseX", "pmouseY", "winMouseX", "winMouseY", "touches", "frameCount", "deltaTime",
  "focused", "key", "keyCode", "keyIsPressed", "mouseIsPressed", "mouseButton", "windowWidth", "windowHeight",
  "displayWidth", "displayHeight", "pixels", "drawingContext", "movedX", "movedY", "accelerationX", "accelerationY", "rotationX", "rotationY",
]);

const THREE_UNAVAILABLE = ["OrbitControls", "TextureLoader", "GLTFLoader", "FontLoader", "EffectComposer", "CubeTextureLoader", "ImageLoader"];
const P5_ONLY = ["createCanvas", "resizeCanvas", "createGraphics", "background", "noiseSeed", "randomSeed"];

export function validateSketch(code, params, renderer = "p5") {
  const errors = [];
  if (Buffer.byteLength(code, "utf8") > MAX_BYTES) errors.push(`code is larger than ${MAX_BYTES} bytes`);

  let ast;
  try {
    ast = acorn.parse(code, { ecmaVersion: 2020, sourceType: "script" });
  } catch (e) {
    errors.push(`syntax not supported by Chrome 84 (ES2020): ${e.message}`);
    return errors;
  }

  const topFunctions = new Set();
  const topVars = new Set();
  for (const node of ast.body) {
    if (node.type === "FunctionDeclaration") topFunctions.add(node.id.name);
    if (node.type === "VariableDeclaration") for (const d of node.declarations) if (d.id.type === "Identifier") topVars.add(d.id.name);
  }
  for (const fn of ["setup", "draw"]) if (!topFunctions.has(fn)) errors.push(`missing top-level function ${fn}()`);
  if (!topVars.has("PARAMS")) errors.push("missing top-level `var PARAMS = {...}`");
  if (renderer === "p5") {
    for (const name of [...topFunctions, ...topVars]) {
      if (P5_GLOBALS.has(name)) errors.push(`top-level name "${name}" overwrites the p5.js built-in of the same name; rename it`);
    }
  }

  if (!["p5", "three"].includes(renderer)) errors.push(`unknown renderer: ${renderer}`);
  walk.full(ast, (node) => {
    if (node.type === "Identifier" && BANNED_IDENTIFIERS.includes(node.name) && !(node.name === "WEBGL" && renderer !== "p5")) {
      errors.push(`forbidden identifier: ${node.name}`);
    }
    if (renderer !== "p5" && node.type === "CallExpression" && node.callee.type === "Identifier" && P5_ONLY.includes(node.callee.name)) {
      errors.push(`p5.js is not loaded for renderer "${renderer}": ${node.callee.name}() is undefined`);
    }
    if (renderer === "three" && node.type === "MemberExpression" && !node.computed && THREE_UNAVAILABLE.includes(node.property.name)) {
      errors.push(`THREE.${node.property.name} is not available (core three.js r160 only, no external assets)`);
    }
    if (node.type === "MemberExpression" && !node.computed && BANNED_MEMBERS.includes(node.property.name)) {
      errors.push(`API not available in Chrome 84: .${node.property.name}`);
    }
    if (node.type === "NewExpression" && node.callee.type === "Identifier" && node.callee.name === "Function") errors.push("forbidden: new Function");
    if (node.type === "MemberExpression" && node.object.type === "Identifier" && node.object.name === "document") errors.push("forbidden: document access");
    if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "text") errors.push("forbidden: text() drawing");
  });

  // PARAMS のキーと params スキーマの一致
  const decl = ast.body.find((n) => n.type === "VariableDeclaration" && n.declarations.some((d) => d.id.name === "PARAMS"));
  const init = decl && decl.declarations.find((d) => d.id.name === "PARAMS").init;
  if (init && init.type === "ObjectExpression") {
    const keys = init.properties.map((p) => (p.key.type === "Identifier" ? p.key.name : p.key.value));
    const schemaKeys = params.map((p) => p.key);
    for (const k of schemaKeys) if (!keys.includes(k)) errors.push(`params key "${k}" is not in PARAMS`);
    for (const k of keys) if (!schemaKeys.includes(k)) errors.push(`PARAMS key "${k}" is not described in params`);
  }
  return [...new Set(errors)];
}
