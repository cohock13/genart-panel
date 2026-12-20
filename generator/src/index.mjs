// generator Lambda：毎日の作品を1つ作って公開する。
// EventBridge Scheduler が 20 分ごとに呼ぶ（日本時間）。呼ばれるたびに「今日の作品」の状態を 1 歩進める：
//   まだ何もない → お題を作って Batch API に送る
//   バッチ処理中 → 何もしない（次の呼び出しで見る）
//   バッチ完了   → 静的検証 → 実行テスト（ヘッドレス Chromium）→ サムネイル → S3 に保存 → manifest.json に追加
//   検証・テストで不合格 → エラー内容を添えて修正を依頼（最大 3 回）。それでも駄目なら、その日は諦める（通知はしない）
// 状態は非公開バケットの state/<日付>.json に置く。
// 手動実行： {"date":"2026-12-13"}（その日の分を作る） / {"action":"selftest","id":"<arts の作品ID>"}（テストだけ）
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { CloudFrontClient, CreateInvalidationCommand } from "@aws-sdk/client-cloudfront";
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeBriefs, briefMessage } from "./lib/brief.mjs";
import { validateSketch } from "./lib/validate.mjs";
import { SCHEMA } from "./lib/schema.mjs";
import { runtimeTest } from "./runtime-test.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const CONTENT = process.env.CONTENT_BUCKET;
const STATE = process.env.STATE_BUCKET;
const DIST = process.env.DISTRIBUTION_ID;
const MODEL = process.env.MODEL || "claude-sonnet-5-5";
const EFFORT = process.env.EFFORT || "medium";
const PROMPT = process.env.PROMPT_VERSION || "v4";
const MAX_ATTEMPTS = 3;
const MAX_TOKENS = 32000;
const PRICE = { "claude-sonnet-5-5": [2, 10], "claude-opus-5-5": [4, 20] }[MODEL] || [0, 0];

const s3 = new S3Client({});
const ssm = new SSMClient({});
const cf = new CloudFrontClient({});

async function getJson(bucket, key) {
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    return JSON.parse(await r.Body.transformToString());
  } catch (e) {
    if (e.name === "NoSuchKey") return null;
    throw e;
  }
}
const put = (bucket, key, body, type, cache) =>
  s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: type, CacheControl: cache }));
const putState = (st) => put(STATE, `state/${st.date}.json`, JSON.stringify(st, null, 2), "application/json");

const jstDate = (t = Date.now()) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
const showFromOf = (date) => new Date(date + "T06:00:00+09:00");
const log = (...a) => console.log(...a);

let client;
async function anthropic() {
  if (client) return client;
  // キーは SSM から読んでメモリにだけ置く（ログには出さない）
  const r = await ssm.send(new GetParameterCommand({ Name: "/genart/anthropic-api-key", WithDecryption: true }));
  client = new Anthropic({ apiKey: r.Parameter.Value });
  return client;
}

// 直近の作品（お題の重なりを避けるため）
async function recentWorks(man, limit = 10) {
  const out = [], seen = new Set();
  const hist = [...man.history].sort((a, b) => Date.parse(b.showFrom) - Date.parse(a.showFrom));
  for (const h of hist) {
    if (out.length >= limit) break;
    const m = await getJson(CONTENT, `arts/${h.id}/meta.json`);
    if (!m || seen.has(m.title)) continue;
    seen.add(m.title);
    out.push({ title: m.title, technique: m.technique, techniqueId: m.brief && m.brief.techniqueId, palette: m.palette });
  }
  return out;
}

async function submit(st) {
  const system = fs.readFileSync(path.join(here, "prompts", `system-${PROMPT}.md`), "utf8");
  const c = await anthropic();
  const batch = await c.messages.batches.create({
    requests: [{
      custom_id: `daily-${st.date}-${st.attempts + 1}`,
      params: { model: MODEL, max_tokens: MAX_TOKENS, output_config: { effort: EFFORT, format: { type: "json_schema", schema: SCHEMA } }, system, messages: st.messages },
    }],
  });
  st.attempts += 1;
  st.batchId = batch.id;
  st.status = "submitted";
  st.log.push({ at: new Date().toISOString(), event: "submitted", batch: batch.id, attempt: st.attempts });
  log(`submitted ${batch.id} (attempt ${st.attempts})`);
}

async function start(date, man) {
  const recent = await recentWorks(man);
  const day = Math.floor(Date.parse(date) / 86400000);
  const [brief] = makeBriefs({ n: 1, seed: day, dates: [showFromOf(date)], recent, toneStart: day % 3 });
  brief.id = `01-${brief.techniqueId}`;
  const st = {
    date, status: "new", attempts: 0, costUsd: 0, brief, recent, log: [],
    id: `${date.replace(/-/g, "")}T0600-${MODEL.replace(/^claude-/, "").replace(/-\d.*$/, "")}-${EFFORT}-${PROMPT}-${brief.techniqueId}`,
    messages: [{ role: "user", content: briefMessage(brief, recent) }],
  };
  log(`brief ${date}: ${brief.techniqueId} | ${brief.tone} | ${brief.motif} | ${brief.palette}`);
  await submit(st);
  return st;
}

function failOrRetry(st, errors, msgContent, fresh) {
  st.lastErrors = errors;
  st.log.push({ at: new Date().toISOString(), event: "rejected", attempt: st.attempts, errors: errors.map((e) => e.slice(0, 300)) });
  log(`rejected (attempt ${st.attempts}): ${errors.join("; ").slice(0, 300)}`);
  if (st.attempts >= MAX_ATTEMPTS) { st.status = "failed"; return false; }
  if (fresh || !msgContent) st.messages = [st.messages[0]];
  else st.messages = [st.messages[0], { role: "assistant", content: msgContent },
    { role: "user", content: `Your piece failed automated checks:\n- ${errors.join("\n- ")}\nFix the cause and return the corrected, complete JSON object. Keep the same idea.` }];
  return true;
}

async function collect(st, man) {
  const c = await anthropic();
  const batch = await c.messages.batches.retrieve(st.batchId);
  if (batch.processing_status !== "ended") { log(`waiting ${st.batchId}: ${batch.processing_status}`); return false; }
  let r = null;
  for await (const x of await c.messages.batches.results(st.batchId)) r = x;
  if (!r || r.result.type !== "succeeded") {
    if (failOrRetry(st, [`batch result ${r ? r.result.type : "missing"}`], null, true)) await submit(st);
    return true;
  }
  const msg = r.result.message;
  const u = msg.usage;
  const cost = (((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0)) * PRICE[0] + (u.output_tokens || 0) * PRICE[1]) / 1e6 * 0.5;
  st.costUsd += cost;
  st.log.push({ at: new Date().toISOString(), event: "collected", attempt: st.attempts, output_tokens: u.output_tokens, costUsd: cost, stop: msg.stop_reason });

  let art = null, errors = [];
  if (msg.stop_reason === "refusal") errors = ["refused"];
  else if (msg.stop_reason === "max_tokens") errors = [`hit max_tokens (${MAX_TOKENS}); make the code shorter`];
  else {
    try { art = JSON.parse(msg.content.filter((x) => x.type === "text").map((x) => x.text).join("")); } catch (e) { errors = [`invalid JSON: ${e.message}`]; }
    if (art) errors = validateSketch(art.code, art.params, art.renderer);
  }
  if (!errors.length) {
    const { code, ...rest } = art;
    const meta = { id: st.id, ...rest, brief: st.brief, model: MODEL, servedBy: msg.model, effort: EFFORT, promptVersion: PROMPT,
      batch: true, attempts: st.attempts, usage: { costUsd: st.costUsd }, createdAt: new Date().toISOString() };
    const t = await runtimeTest(st.id, code, meta);
    st.log.push({ at: new Date().toISOString(), event: "runtime-test", ok: t.ok, errors: t.errors, stalled: t.stalled, diag: t.diag, seconds: t.seconds, browser: t.browser });
    if (t.ok) { await publish(st, man, code, meta, t.thumb); return true; }
    errors = [...t.errors, t.stalled].filter(Boolean).map((e) => `runtime test failed (${t.failedAt || "?"}): ${e}`);
  }
  if (failOrRetry(st, errors, msg.content, msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens")) await submit(st);
  return true;
}

async function publish(st, man, code, meta, thumb) {
  const IMM = "public, max-age=31536000, immutable";
  await put(CONTENT, `arts/${st.id}/sketch.js`, code, "text/javascript", IMM);
  await put(CONTENT, `arts/${st.id}/meta.json`, JSON.stringify(meta, null, 2), "application/json", IMM);
  await put(CONTENT, `arts/${st.id}/thumb.jpg`, thumb, "image/jpeg", IMM);
  // manifest は最新を読み直してから書く（ほかに書く人はいないが、念のため）
  const cur = (await getJson(CONTENT, "manifest.json")) || man;
  const showFrom = showFromOf(st.date);
  cur.history = cur.history.filter((h) => h.id !== st.id);
  cur.history.push({ id: st.id, title: meta.title_ja, renderer: meta.renderer, createdAt: meta.createdAt, showFrom: showFrom.toISOString(), status: "ok" });
  cur.history.sort((a, b) => Date.parse(b.showFrom) - Date.parse(a.showFrom));
  cur.latest = cur.history[0].id;
  cur.updatedAt = new Date().toISOString();
  cur.lastGeneration = { at: new Date().toISOString(), ok: true, id: st.id, date: st.date, reason: null };
  await put(CONTENT, "manifest.json", JSON.stringify(cur, null, 2) + "\n", "application/json", "public, max-age=30");
  await cf.send(new CreateInvalidationCommand({ DistributionId: DIST, InvalidationBatch: { CallerReference: `gen-${Date.now()}`, Paths: { Quantity: 1, Items: ["/manifest.json"] } } }));
  st.status = "published";
  st.log.push({ at: new Date().toISOString(), event: "published", id: st.id, title: meta.title_ja });
  log(`published ${st.id} ${meta.title_ja} ($${st.costUsd.toFixed(3)})`);
}

async function markFailed(st) {
  const cur = await getJson(CONTENT, "manifest.json");
  if (!cur) return;
  // より新しい日付の作品がすでに成功していれば、その記録を残す（過去の日の取り直しで上書きしない）
  if (cur.lastGeneration && cur.lastGeneration.ok && cur.lastGeneration.date > st.date) return;
  cur.lastGeneration = { at: new Date().toISOString(), ok: false, id: null, date: st.date, reason: (st.lastErrors || []).join("; ").slice(0, 300) };
  await put(CONTENT, "manifest.json", JSON.stringify(cur, null, 2) + "\n", "application/json", "public, max-age=30");
}

export async function handler(event = {}) {
  if (event.action === "selftest") {
    // id: arts の作品をテスト / stateDate: その日の状態に残っている最後の応答のコードをテスト（原因調べ用）
    let id = event.id, code, meta;
    if (event.stateDate) {
      const st = await getJson(STATE, `state/${event.stateDate}.json`);
      const last = [...st.messages].reverse().find((m) => m.role === "assistant");
      const art = JSON.parse(last.content.filter((x) => x.type === "text").map((x) => x.text).join(""));
      ({ code, ...meta } = art);
      id = "selftest";
    } else {
      code = await (await s3.send(new GetObjectCommand({ Bucket: CONTENT, Key: `arts/${id}/sketch.js` }))).Body.transformToString();
      meta = await getJson(CONTENT, `arts/${id}/meta.json`);
    }
    const t = await runtimeTest(id, code, meta);
    const { thumb, ...rest } = t;
    return { ...rest, thumbBytes: thumb ? thumb.length : 0 };
  }
  const date = event.date || jstDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("bad date");
  const man = await getJson(CONTENT, "manifest.json");
  let st = await getJson(STATE, `state/${date}.json`);
  if (st && (st.status === "published" || st.status === "failed")) return { date, status: st.status };
  if (!st) st = await start(date, man);
  else if (st.status === "submitted") {
    await collect(st, man);
    if (st.status === "failed") await markFailed(st);
  }
  await putState(st);
  return { date, status: st.status, attempts: st.attempts, id: st.id };
}
