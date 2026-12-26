// phone-check — has this iPhone already had its free scripts? Apple DeviceCheck keeps two yes/no marks per
// phone for our developer team; lynxr uses the first one (bit0) for "free scripts taken". Apple never tells
// us which phone it is, and the mark survives deleting the app and erasing the phone.
//
// The answer is stored for the account (phone_check() in supabase/account_limits.sql), and the database
// decides what it means: nothing at all until lynxr_limits.phone_from is set.
//
// DEPLOY: Supabase dashboard → Edge Functions → Deploy a new function → Via Editor → name `phone-check` →
//         paste this whole file → Deploy. Then Details → "Enforce JWT verification" OFF: this code does its
//         own sign-in check, like billing-checkout. After EVERY redeploy, confirm the toggle is still off.
// SECRETS: APPLE_TEAM_ID              10 characters, developer.apple.com → Membership details
//          DEVICECHECK_KEY_ID         10 characters, from the key
//          DEVICECHECK_PRIVATE_KEY    the whole .p8 file of a key with DeviceCheck turned on
//          SUPABASE_URL and the service key are injected by the platform.
//
// CALL (creator's access token as Authorization: Bearer …):
//   POST {}                             → 200 { "state": "fresh" | "used" | "needed" }   ("needed" = send a token)
//   POST { "token": "<DCDevice token>" } → 200 { "state": "fresh" | "used" }
//   400 bad_request | bad_token · 401 not_signed_in · 503 try_later (nothing was decided; ask again)

const SB_URL = Deno.env.get("SUPABASE_URL")!;
// DUPLICATED from billing-checkout/index.ts: a dashboard-pasted function is one file.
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
const APPLE = "https://api.devicecheck.apple.com/v1/";   // TestFlight and App Store builds; a build run from Xcode is refused here
const TIMEOUT_MS = 8000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function callerId(token: string): Promise<string | null> {
  const res = await fetch(`${SB_URL}/auth/v1/user`, {
    headers: { apikey: SB_SERVICE, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status >= 500) throw new Error(`auth ${res.status}`);
  if (!res.ok) return null;
  const u = await res.json();
  return u?.id && !u.is_anonymous ? u.id as string : null;
}

/** The account's stored answer, after storing `state` when one is given. */
async function stored(creator: string, state: string | null): Promise<string | null> {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/phone_check`, {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_creator: creator, p_state: state }),
  });
  if (!res.ok) throw new Error(`phone_check ${res.status}`);
  return await res.json();
}

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Apple's ES256 sign-in token, from the .p8 key. */
async function appleJwt(): Promise<string> {
  const pem = (Deno.env.get("DEVICECHECK_PRIVATE_KEY") ?? "").replace(/\\n/g, "\n").replace(/-----[^-]+-----|\s/g, "");
  const kid = Deno.env.get("DEVICECHECK_KEY_ID"), iss = Deno.env.get("APPLE_TEAM_ID");
  if (!pem || !kid || !iss) throw new Error("the DeviceCheck secrets are not set");
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const enc = new TextEncoder();
  const body = b64url(enc.encode(JSON.stringify({ alg: "ES256", kid }))) + "." +
    b64url(enc.encode(JSON.stringify({ iss, iat: Math.floor(Date.now() / 1000) })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(body)));
  return body + "." + b64url(sig);
}

class BadToken extends Error {}

async function apple(path: string, jwt: string, token: string, extra: object = {}): Promise<string> {
  const res = await fetch(APPLE + path, {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ device_token: token, transaction_id: crypto.randomUUID(), timestamp: Date.now(), ...extra }),
  });
  const text = await res.text();
  if (res.status === 400 && /device token/i.test(text)) throw new BadToken();
  if (!res.ok) throw new Error(`apple ${path} ${res.status} ${text.slice(0, 80)}`);
  return text;
}

/** bit0. A phone nobody has marked answers 200 with a sentence instead of JSON. */
function isMarked(text: string): boolean {
  if (/bit state/i.test(text)) return false;
  const bit0 = JSON.parse(text).bit0;
  if (typeof bit0 !== "boolean") throw new Error("apple sent no bit0");
  return bit0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const bearer = (req.headers.get("authorization") ?? "").match(/^Bearer (\S+)$/i)?.[1];
    const creator = bearer ? await callerId(bearer) : null;
    if (!creator) return json({ error: "not_signed_in" }, 401);

    const raw = await req.text();
    let token: unknown;
    try { token = raw.length <= 20_000 ? JSON.parse(raw || "{}")?.token : null; } catch { token = null; }
    if (token !== undefined && (typeof token !== "string" || !/^[A-Za-z0-9+/=]{20,}$/.test(token)))
      return json({ error: "bad_request" }, 400);

    // One answer per account, for good: signing in on a second phone doesn't use that phone up.
    const before = await stored(creator, null);
    if (before === "fresh" || before === "used") return json({ state: before });
    if (token === undefined) return json({ state: "needed" });

    const jwt = await appleJwt();
    if (isMarked(await apple("query_two_bits", jwt, token as string))) {
      // Marked while this account was "pending" means our own last try marked it and then lost the answer.
      return json({ state: await stored(creator, before === "pending" ? "fresh" : "used") });
    }
    await stored(creator, "pending");
    await apple("update_two_bits", jwt, token as string, { bit0: true });
    return json({ state: await stored(creator, "fresh") });
  } catch (e) {
    if (e instanceof BadToken) return json({ error: "bad_token" }, 400);
    console.error("phone-check:", e instanceof Error ? e.message : "failed");
    return json({ error: "try_later" }, 503);
  }
});
