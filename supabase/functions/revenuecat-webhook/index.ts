// revenuecat-webhook — maps verified RevenueCat subscription events into Lynxr's
// existing provider-neutral billing ledger (`public.ingest_billing_event`).
//
// DEPLOY: Supabase Edge Functions → `revenuecat-webhook` → **Verify JWT: OFF**.
// SECRETS:
//   REVENUECAT_WEBHOOK_SECRET  Exact Bearer token configured in RevenueCat →
//                              Project → Integrations → Webhooks → Authorization header.
//   SUPABASE_URL and service-role key are injected by Supabase automatically.
//
// SECURITY:
//   - Fails closed if REVENUECAT_WEBHOOK_SECRET is unset or empty.
//   - Constant-time comparison on the Authorization header.
//   - Namespaces event IDs with `rc:` so they can never collide with Stripe events.
//   - Never grants entitlements for TEST events or non-UUID app_user_id values.
//   - Logs only event type, truncated IDs, and result summaries — never tokens/receipts.

const SB_URL = Deno.env.get("SUPABASE_URL")!;

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const dict = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const first = Object.values(dict).find((v) => typeof v === "string" && v);
    if (first) return first as string;
  } catch { /* fall through */ }
  throw new Error("no service role key in the environment");
}
const SB_SERVICE = serviceKey();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = new TextEncoder();

function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function authorized(header: string | null): boolean {
  const expected = (Deno.env.get("REVENUECAT_WEBHOOK_SECRET") ?? "").trim();
  if (!expected) return false;
  const presented = (header ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!presented) return false;
  return safeEqual(enc.encode(presented), enc.encode(expected));
}

const isoMs = (ms: unknown): string | null =>
  typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;

function mapEventStatus(event: Record<string, unknown>): {
  status: string | null;
  periodEnd: string | null;
  cancelAt: string | null;
} {
  const type = String(event.type ?? "");
  const exp = isoMs(event.expiration_at_ms);
  const cancelReason = String(event.cancel_reason ?? "");

  switch (type) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "UNCANCELLATION":
    case "PRODUCT_CHANGE":
    case "SUBSCRIPTION_EXTENDED":
      return { status: "active", periodEnd: exp, cancelAt: null };
    case "CANCELLATION":
      // Immediate revocation on refund/support cancel; otherwise keep active until period end.
      if (cancelReason === "CUSTOMER_SUPPORT") {
        return { status: "canceled", periodEnd: exp, cancelAt: exp };
      }
      return { status: "active", periodEnd: exp, cancelAt: exp };
    case "BILLING_ISSUE":
      return { status: "past_due", periodEnd: exp, cancelAt: null };
    case "SUBSCRIPTION_PAUSED":
      return { status: "paused", periodEnd: exp, cancelAt: null };
    case "EXPIRATION":
      return { status: "canceled", periodEnd: exp, cancelAt: exp };
    case "TEST":
    case "TRANSFER":
    case "SUBSCRIBER_ALIAS":
    default:
      return { status: null, periodEnd: exp, cancelAt: null };
  }
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SB_SERVICE,
      Authorization: `Bearer ${SB_SERVICE}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn} ${res.status}`);
  return text ? JSON.parse(text) : null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  if (!authorized(req.headers.get("authorization"))) {
    console.warn("revenuecat webhook: unauthorized");
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
  }

  let body: { event?: Record<string, unknown> };
  try {
    body = JSON.parse(await req.text());
  } catch {
    return new Response(JSON.stringify({ error: "bad json" }), { status: 400 });
  }

  const event = body?.event;
  if (!event || typeof event !== "object") {
    return new Response(JSON.stringify({ error: "missing event" }), { status: 400 });
  }

  const eventId = String(event.id ?? "").trim();
  const type = String(event.type ?? "").trim();
  if (!eventId || !type) {
    return new Response(JSON.stringify({ error: "invalid event" }), { status: 400 });
  }

  const rawUser = String(event.app_user_id ?? "").trim();
  const creator = UUID_RE.test(rawUser) ? rawUser : null;
  if (type !== "TEST" && !creator) {
    console.warn("revenuecat webhook: non-uuid app_user_id", type);
    return new Response(JSON.stringify({ ignored: true, reason: "invalid_app_user_id" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { status, periodEnd, cancelAt } = mapEventStatus(event);
  const rawPriceId = typeof event.product_id === "string" ? event.product_id : null;
  // Preserve Stripe's live `pro.provider_price_id` on `lynxr_billing_plans` by mapping
  // RevenueCat's Apple product ID when REVENUECAT_PRO_PRICE_ID is configured.
  const mappedPro = (Deno.env.get("REVENUECAT_PRO_PRICE_ID") ?? "").trim();
  const priceId = rawPriceId === "lynxr_unlimited_monthly" && mappedPro ? mappedPro : rawPriceId;
  const subscription =
    typeof event.original_transaction_id === "string"
      ? event.original_transaction_id
      : typeof event.transaction_id === "string"
        ? event.transaction_id
        : null;
  const customer = creator ? `rc:${creator}` : null;

  try {
    const out = await rpc("ingest_billing_event", {
      p_event_id: `rc:${eventId}`,
      p_event_type: `revenuecat.${type.toLowerCase()}`,
      p_occurred_at: isoMs(event.event_timestamp_ms),
      p_creator: creator,
      p_customer: customer,
      p_subscription: subscription,
      p_status: status,
      p_price_id: priceId,
      p_period_end: periodEnd,
      p_cancel_at: cancelAt,
      p_summary: {
        provider: "revenuecat",
        type,
        status,
        product_id: priceId,
        environment: typeof event.environment === "string" ? event.environment : null,
      },
    });
    console.log("rc event", type, eventId.slice(0, 12), creator ? creator.slice(0, 8) : "-");
    return new Response(JSON.stringify(out ?? {}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("rc ingest failed", type, String(e).slice(0, 120));
    // Return 500 so RevenueCat retries delivery.
    return new Response(JSON.stringify({ error: "ingest failed" }), { status: 500 });
  }
});
