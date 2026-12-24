// instagram-webhook — Meta webhook verification & signed event ingestion
// for Instagram Unified Login (comments/messages brand-deal routing foundation).
//
// DEPLOY: Supabase Edge Functions → `instagram-webhook` → **Verify JWT: OFF**.
// SECRETS:
//   META_APP_SECRET            Meta App Secret (HMAC-SHA256 verification of X-Hub-Signature-256).
//   META_WEBHOOK_VERIFY_TOKEN  Random token matching Meta Dashboard → Webhooks Verify Token.
//   META_MESSAGING_ENABLED     Optional ("true" to ingest messaging events; default "false").
//
// SECURITY:
//   - Fails closed if META_APP_SECRET or META_WEBHOOK_VERIFY_TOKEN is unset.
//   - Constant-time comparisons for both verify token and X-Hub-Signature-256.
//   - Deduplicates events via deterministic SHA-256 event_key before persistence.
//   - Never logs raw webhook payloads, message bodies, or secrets.

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const enc = new TextEncoder();

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const dict = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const first = Object.values(dict).find((v) => typeof v === "string" && v);
    if (first) return first as string;
  } catch { /* fall through */ }
  return "";
}

function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const hex = (buf: ArrayBuffer | Uint8Array): string =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

async function verifySignature(raw: Uint8Array, header: string | null, secret: string): Promise<boolean> {
  if (!secret || !header || !header.startsWith("sha256=")) return false;
  const presented = header.slice(7).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(presented)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = hex(await crypto.subtle.sign("HMAC", key, new Uint8Array(raw).buffer));
  return safeEqual(enc.encode(sig), enc.encode(presented));
}

export type WebhookEventEnvelope = {
  eventKey: string;
  igAccountId: string;
  eventType: "message" | "comment" | "other";
  occurredAt: string;
};

export async function extractWebhookEnvelopes(payload: any): Promise<WebhookEventEnvelope[]> {
  if (!payload || payload.object !== "instagram" || !Array.isArray(payload.entry)) return [];
  const out: WebhookEventEnvelope[] = [];
  for (const entry of payload.entry) {
    const igAccountId = typeof entry?.id === "string" ? entry.id : "";
    if (!/^[0-9]{1,32}$/.test(igAccountId)) continue;
    const entryTime =
      typeof entry?.time === "number" && entry.time > 0
        ? new Date(entry.time * (entry.time > 1e12 ? 1 : 1000)).toISOString()
        : new Date().toISOString();

    for (const m of Array.isArray(entry?.messaging) ? entry.messaging : []) {
      const mid = String(m?.message?.mid ?? m?.postback?.mid ?? "");
      const ts = String(m?.timestamp ?? entry?.time ?? "");
      const sender = String(m?.sender?.id ?? "");
      const eventKey = await sha256Hex(`ig:msg:${igAccountId}:${sender}:${mid}:${ts}`);
      out.push({ eventKey, igAccountId, eventType: "message", occurredAt: entryTime });
    }

    for (const c of Array.isArray(entry?.changes) ? entry.changes : []) {
      const field = String(c?.field ?? "");
      const id = String(c?.value?.id ?? c?.value?.comment_id ?? "");
      const eventKey = await sha256Hex(`ig:chg:${igAccountId}:${field}:${id}:${entry?.time ?? ""}`);
      out.push({
        eventKey,
        igAccountId,
        eventType: field === "comments" ? "comment" : "other",
        occurredAt: entryTime,
      });
    }
  }
  return out;
}

async function persistEvent(ev: WebhookEventEnvelope): Promise<boolean> {
  const key = serviceKey();
  if (!SB_URL || !key) return false;
  const res = await fetch(`${SB_URL}/rest/v1/lynxr_instagram_webhook_events`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify({
      event_key: ev.eventKey,
      ig_account_id: ev.igAccountId,
      event_type: ev.eventType,
      occurred_at: ev.occurredAt,
      expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    }),
  });
  return res.ok;
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode") ?? "";
    const token = url.searchParams.get("hub.verify_token") ?? "";
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    const expected = (Deno.env.get("META_WEBHOOK_VERIFY_TOKEN") ?? "").trim();
    if (
      mode === "subscribe" &&
      expected &&
      token &&
      safeEqual(enc.encode(token), enc.encode(expected))
    ) {
      return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    }
    return new Response("forbidden", { status: 403 });
  }

  if (req.method !== "POST") return new Response("method", { status: 405 });

  const secret = (Deno.env.get("META_APP_SECRET") ?? "").trim();
  const raw = new Uint8Array(await req.arrayBuffer());
  if (raw.byteLength > 1_000_000) return new Response("payload too large", { status: 413 });
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256"), secret))) {
    console.warn("instagram-webhook: invalid signature");
    return new Response("forbidden", { status: 403 });
  }

  let payload: any;
  try {
    payload = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return new Response("bad json", { status: 400 });
  }

  const messagingEnabled = (Deno.env.get("META_MESSAGING_ENABLED") ?? "false") === "true";
  const events = await extractWebhookEnvelopes(payload);
  let stored = 0;
  for (const ev of events) {
    if (ev.eventType === "message" && !messagingEnabled) continue;
    if (await persistEvent(ev)) stored++;
  }
  console.log("instagram-webhook: accepted", events.length, "stored", stored);
  return Response.json({ ok: true, received: events.length, stored });
});
