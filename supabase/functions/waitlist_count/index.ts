// supabase/functions/waitlist_count/index.ts -- the landing's live count, and nothing else (2026-12-08).
//
// The owner deployed the landing's count under this name ("just rename whatever you told me to make right now as
// waitlist_count to match whats in supabse"), so the page's "waitlist: N creators" pill asks THIS function
// (home.js, window.lynxrWaitlist.count). What is live under this name on 2026-12-08 is a full copy of the waitlist
// function, which answers {"action":"count"} the same way. This file is the count on its own: paste it over that copy
// in the dashboard (Edge Functions -> waitlist_count -> Code -> Deploy updates, "Verify JWT" OFF) to close the second,
// unneeded door to joins and emails. The page works either way.
//
// POST {"action":"count"} from an allowed origin -> {"count": N}: everyone who joined the waitlist and has not left
// (lynxr_waitlist rows with no unsubscribed_at). Only the number leaves. Read with the service key, counted by
// PostgREST (Prefer: count=exact, no rows returned), cached in this instance for a minute so a busy page costs one
// query a minute. Anything else -> {"status":"error"}. Pure ASCII: this file is pasted into the dashboard by hand.

const SB_URL = Deno.env.get("SUPABASE_URL")!;
// DUPLICATED from waitlist/index.ts: the legacy name first, then the first value of SUPABASE_SECRET_KEYS.
function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const dict = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const first = Object.values(dict).find((v) => typeof v === "string" && v);
    if (first) return first as string;
  } catch { /* fall through to the throw below */ }
  throw new Error("no service role key in the environment");
}
const SB_SERVICE = serviceKey();

const ORIGINS = ["https://lynxr.io", "http://localhost:8811", "http://127.0.0.1:8811"];
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": ORIGINS.includes(origin ?? "") ? origin! : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** The count, kept for a minute per function instance (n -1 = not read yet). */
let liveCount = { n: -1, at: 0 };

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST" || !ORIGINS.includes(origin ?? "")) return json({ status: "forbidden" }, 403, origin);
  let action = "";
  try { const b = JSON.parse(await req.text()); action = String(b?.action ?? ""); } catch { /* refused below */ }
  if (action !== "count") return json({ status: "error", error: "unknown_action" }, 400, origin);
  try {
    const now = Date.now();
    if (liveCount.n < 0 || now - liveCount.at > 60_000) {
      const r = await fetch(`${SB_URL}/rest/v1/lynxr_waitlist?select=created_at&unsubscribed_at=is.null`, {
        headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, Prefer: "count=exact", "Range-Unit": "items", Range: "0-0" },
        signal: AbortSignal.timeout(8000),
      });
      const total = Number((r.headers.get("content-range") || "").split("/")[1]);
      if (r.ok && Number.isFinite(total)) liveCount = { n: total, at: now };
    }
    return json(liveCount.n >= 0 ? { count: liveCount.n } : { status: "error" }, 200, origin);
  } catch (e) {
    console.error("waitlist_count error", String(e).slice(0, 120));
    return json({ status: "error" }, 200, origin);
  }
});
