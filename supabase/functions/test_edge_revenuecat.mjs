// Offline tests for revenuecat-webhook (no Deno, Supabase, or network required).
//   node supabase/functions/test_edge_revenuecat.mjs
import assert from "node:assert/strict";

const DIR = new URL(".", import.meta.url).pathname;
const ENV = {
  SUPABASE_URL: "https://sb.test",
  SUPABASE_SECRET_KEYS: JSON.stringify({ sb_secret: "service-role-key" }),
  REVENUECAT_WEBHOOK_SECRET: "rc-webhook-test-secret",
};
const UID = "11111111-2222-3333-4444-555555555555";

let handler = null;
globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };

let rpcCalls = [];
let rpcStatus = 200;
globalThis.fetch = async (url, init = {}) => {
  rpcCalls.push({ url: String(url), body: JSON.parse(String(init.body || "{}")) });
  return new Response(JSON.stringify({ ok: rpcStatus === 200 }), { status: rpcStatus });
};

const logs = [];
for (const k of ["log", "warn", "error"]) console[k] = (...a) => logs.push(a.join(" "));

await import(`${DIR}/revenuecat-webhook/index.ts`);

const send = (event, auth = `Bearer ${ENV.REVENUECAT_WEBHOOK_SECRET}`) =>
  handler(new Request("https://fn.test/functions/v1/revenuecat-webhook", {
    method: "POST",
    headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify({ event }),
  }));

const nowMs = Date.now();
const futureMs = nowMs + 30 * 86400_000;

let passed = 0;
async function check(name, fn) {
  await fn();
  console.log(`ok   ${name}`);
  passed++;
}

await check("rejects missing/wrong bearer token", async () => {
  const r = await send({ id: "e1", type: "INITIAL_PURCHASE", app_user_id: UID }, "Bearer wrong");
  assert.equal(r.status, 401);
  assert.equal(rpcCalls.length, 0);
});

await check("fails closed when secret is unset", async () => {
  const prev = ENV.REVENUECAT_WEBHOOK_SECRET;
  delete ENV.REVENUECAT_WEBHOOK_SECRET;
  try {
    const r = await send({ id: "e2", type: "INITIAL_PURCHASE", app_user_id: UID });
    assert.equal(r.status, 401);
  } finally {
    ENV.REVENUECAT_WEBHOOK_SECRET = prev;
  }
});

await check("INITIAL_PURCHASE activates subscription with rc: namespaced event id", async () => {
  rpcCalls = [];
  const r = await send({
    id: "evt_001",
    type: "INITIAL_PURCHASE",
    app_user_id: UID,
    product_id: "lynxr_unlimited_monthly",
    original_transaction_id: "tx_123",
    event_timestamp_ms: nowMs,
    expiration_at_ms: futureMs,
    environment: "SANDBOX",
  });
  assert.equal(r.status, 200);
  assert.equal(rpcCalls.length, 1);
  const b = rpcCalls[0].body;
  assert.equal(b.p_event_id, "rc:evt_001");
  assert.equal(b.p_creator, UID);
  assert.equal(b.p_status, "active");
  assert.equal(b.p_price_id, "lynxr_unlimited_monthly");
  assert.equal(b.p_subscription, "tx_123");
  assert.equal(b.p_cancel_at, null);
});

await check("CANCELLATION keeps active until period end; CUSTOMER_SUPPORT cancels immediately", async () => {
  rpcCalls = [];
  await send({ id: "evt_c1", type: "CANCELLATION", app_user_id: UID, expiration_at_ms: futureMs, cancel_reason: "UNSUBSCRIBE" });
  assert.equal(rpcCalls[0].body.p_status, "active");
  assert.ok(rpcCalls[0].body.p_cancel_at);

  rpcCalls = [];
  await send({ id: "evt_c2", type: "CANCELLATION", app_user_id: UID, expiration_at_ms: futureMs, cancel_reason: "CUSTOMER_SUPPORT" });
  assert.equal(rpcCalls[0].body.p_status, "canceled");
});

await check("EXPIRATION cancels and TEST never grants entitlement", async () => {
  rpcCalls = [];
  await send({ id: "evt_exp", type: "EXPIRATION", app_user_id: UID, expiration_at_ms: nowMs });
  assert.equal(rpcCalls[0].body.p_status, "canceled");

  rpcCalls = [];
  await send({ id: "evt_test", type: "TEST", app_user_id: "$RCAnonymousID:abc" });
  assert.equal(rpcCalls[0].body.p_status, null);
});

await check("non-UUID app_user_id is ignored for paid events", async () => {
  rpcCalls = [];
  const r = await send({ id: "evt_anon", type: "INITIAL_PURCHASE", app_user_id: "$RCAnonymousID:abc" });
  assert.equal(r.status, 200);
  assert.equal(rpcCalls.length, 0);
});

await check("ledger failure returns 500 so RevenueCat retries", async () => {
  rpcStatus = 500;
  try {
    const r = await send({ id: "evt_err", type: "RENEWAL", app_user_id: UID, expiration_at_ms: futureMs });
    assert.equal(r.status, 500);
  } finally {
    rpcStatus = 200;
  }
});

await check("logs never contain secret or full owner UUID", async () => {
  const text = logs.join("\n");
  assert.ok(!text.includes(ENV.REVENUECAT_WEBHOOK_SECRET));
  assert.ok(!text.includes(UID));
});

console.log(`\nall ${passed} checks passed`);
