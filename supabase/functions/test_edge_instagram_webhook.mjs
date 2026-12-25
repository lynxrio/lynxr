// Deterministic offline tests for instagram-webhook Edge Function.
//   node supabase/functions/test_edge_instagram_webhook.mjs
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

const DIR = new URL(".", import.meta.url).pathname;
const ENV = {
  SUPABASE_URL: "https://sb.test",
  SUPABASE_SECRET_KEYS: JSON.stringify({ sb_secret: "service-key" }),
  META_APP_SECRET: "SYNTHETIC_META_SECRET_XYZ",
  META_WEBHOOK_VERIFY_TOKEN: "SYNTHETIC_VERIFY_TOKEN_123",
  META_MESSAGING_ENABLED: "false",
};

let handler = null;
globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };

let inserts = [];
globalThis.fetch = async (url, init = {}) => {
  inserts.push({ url: String(url), body: JSON.parse(String(init.body || "{}")) });
  return new Response(null, { status: 201 });
};

const logs = [];
for (const k of ["log", "warn", "error"]) console[k] = (...a) => logs.push(a.join(" "));

const mod = await import(`${DIR}/instagram-webhook/index.ts`);

const sign = (raw, secret = ENV.META_APP_SECRET) =>
  "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");

let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
}

await check("GET challenge succeeds only with exact verify token", async () => {
  const ok = await handler(new Request("https://fn.test/instagram-webhook?hub.mode=subscribe&hub.verify_token=SYNTHETIC_VERIFY_TOKEN_123&hub.challenge=9999"));
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "9999");

  const bad = await handler(new Request("https://fn.test/instagram-webhook?hub.mode=subscribe&hub.verify_token=WRONG&hub.challenge=9999"));
  assert.equal(bad.status, 403);
});

await check("POST rejects missing or invalid X-Hub-Signature-256", async () => {
  inserts = [];
  const raw = JSON.stringify({ object: "instagram", entry: [] });
  const r1 = await handler(new Request("https://fn.test/instagram-webhook", { method: "POST", body: raw }));
  assert.equal(r1.status, 403);
  const r2 = await handler(new Request("https://fn.test/instagram-webhook", { method: "POST", headers: { "x-hub-signature-256": sign(raw, "wrong") }, body: raw }));
  assert.equal(r2.status, 403);
  assert.equal(inserts.length, 0);
});

await check("POST stores comment events and gates messaging events behind META_MESSAGING_ENABLED", async () => {
  inserts = [];
  const payload = {
    object: "instagram",
    entry: [
      {
        id: "17841400000000001",
        time: 1800000000,
        messaging: [{ sender: { id: "111" }, message: { mid: "mid.1", text: "Brand deal inquiry" }, timestamp: 1800000000000 }],
        changes: [{ field: "comments", value: { id: "cmt_1", text: "Great reel!" } }],
      },
    ],
  };
  const raw = JSON.stringify(payload);
  const r = await handler(new Request("https://fn.test/instagram-webhook", {
    method: "POST",
    headers: { "x-hub-signature-256": sign(raw), "content-type": "application/json" },
    body: raw,
  }));
  assert.equal(r.status, 200);
  const out = await r.json();
  assert.equal(out.received, 2);
  assert.equal(out.stored, 1); // Only comment stored while META_MESSAGING_ENABLED=false
  assert.equal(inserts[0].body.event_type, "comment");

  // Deduplication: same payload produces identical event_key
  const env1 = await mod.extractWebhookEnvelopes(payload);
  const env2 = await mod.extractWebhookEnvelopes(payload);
  assert.equal(env1[0].eventKey, env2[0].eventKey);
  assert.equal(env1[1].eventKey, env2[1].eventKey);
});

await check("logs contain no secrets or message bodies", async () => {
  const joined = logs.join("\n");
  assert.ok(!joined.includes(ENV.META_APP_SECRET));
  assert.ok(!joined.includes(ENV.META_WEBHOOK_VERIFY_TOKEN));
  assert.ok(!joined.includes("Brand deal inquiry"));
});

console.log(`instagram-webhook: ${passed} checks passed`);
