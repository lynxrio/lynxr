import {tiktokCredentials} from "../_shared/tiktok-config.ts";
import {readMetaPrivacyEvent, metaSubjectHash, metaCodeHash, MetaPrivacyFailure} from "../_shared/meta-privacy.ts";
import {DISPLAY_API, tiktokDisplay, TikTokFailure, type DisplayGrant} from "../_shared/tiktok-display.ts";
import {instagramLogin, InstagramFailure, INSTAGRAM_API} from "../_shared/instagram-login.ts";
// insights-connect — owner-authorized Instagram insights and TikTok Display
// connections. Display counts never imply watch time. Tokens stay encrypted and
// service-only; real provider configuration/approval gates each deployment.
//
// Plan: ~/.claude/plans/lynxr-social-insights.md. THE PRIVACY POLICY IS THE SPEC: privacy/index.html ("connecting an instagram or
// tiktok account") and data-deletion/index.html ("disconnecting an instagram or tiktok account") are live. We never ask for a platform
// password (the platform asks, and hands us a token); disconnecting deletes the token AND the figures read with it; and a token the
// platform rejects is deleted. All three are kept by ONE database function, public.revoke_insights() (supabase/platform_insights.sql),
// and every route below that has to forget a creator calls it rather than deleting anything itself.
//
// Deploy the checked-in function directory with its shared modules using Supabase-supported tooling.
// Shared helpers bound provider protocols; this router owns auth, vault and database lifecycle. Supabase sends everything under
// /functions/v1/insights-connect/... to this file; routeOf() below reads the path after the function name.
//
// DEPLOY (separate production authorization): deploy the complete `insights-connect` directory and imported shared modules.
//         Verify JWT: OFF. The platform's redirect arrives with no JWT at all, and this code does its own auth
//         (callerFromToken() for the creator's own calls, the service key for the worker, an HMAC for Meta). After EVERY redeploy,
//         confirm the toggle is still off.
// SECRETS (Edge Functions → Secrets; they apply immediately, no redeploy). Nothing here is a default you can rely on unless marked:
//   IG_APP_ID, IG_APP_SECRET        Meta app → Instagram → Business login settings
//   INSIGHTS_TOKEN_KEY              base64 of 32 random bytes (`openssl rand -base64 32`). Set HERE ONLY: never on Fly, never in .env,
//                                   never in a committed file. A rotated key makes /token answer key_rotated until it is restored.
//   IG_REDIRECT_URI                 optional. Default <SUPABASE_URL>/functions/v1/insights-connect/ig. It must be BYTE-IDENTICAL to the
//                                   string saved in the Meta dashboard (which may add a trailing slash): set it if they differ.
//   INSIGHTS_REFRESH_BEFORE_DAYS    optional, default 10. The worker sends its own value of the same name with every /token call, and that wins.
//   ── TikTok: new connections require official Login Kit Web + Display mode.
//   TT_API_MODE=display_v2            explicit activation; no guessed Business fallback.
//   TT_CLIENT_KEY, TT_CLIENT_SECRET   preferred canonical pair. Existing TIKTOK_CLIENT_KEY / tiktok_client_secret
//                                   and explicit lowercase/uppercase aliases are supported together; ambiguous/partial pairs fail closed.
//   TT_SCOPES                         comma list EXACTLY as the dashboard lists them. NO DEFAULT: while it is empty this function
//                                     refuses to build a TikTok authorize URL and refuses a TikTok callback. A guessed scope never goes live.
//   TT_REFRESH_URL   legacy Business grants only, not used for new Display grants.
//   TT_REDIRECT_URI  optional, default <SUPABASE_URL>/functions/v1/insights-connect/tt
//   TT_AUTH_ERROR_CODES  comma list of the TikTok response codes that mean "this token is dead for good". NO DEFAULT (unverified): until it
//                        is set a failed TikTok refresh is treated as transient and nothing is deleted.
//   SUPABASE_URL and the service key are injected by the platform; never add them by hand.
//
// ROUTES (path after the function name):
//   POST /            creator's access token as Authorization: Bearer … → { "action":"start", "platform", "handle" } → { "url" }
//   GET  /ig, /ig/    Instagram's redirect URI. Anonymous. Trusts nothing but the single-use state row.
//   GET  /tt, /tt/    TikTok Login Kit Web callback. Native SDK/PKCE is not implied.
//   POST /token       SERVICE ROLE ONLY. The worker's only door to a token. No CORS, and a 404 to anything that fails the bearer check.
//   POST /ig-deauth   Meta's deauthorize callback. Anonymous, HMAC-verified. No CORS.
//   POST /ig-delete   Meta's verified data-deletion callback; atomic receipt + private-data purge.
//   GET /ig-deletion-status?code=…  Opaque receipt capability, exact scope; no identifiers or analytics.
//
// ENCRYPTION. AES-256-GCM through WebCrypto: 12 random bytes of nonce, ciphertext (with its tag) appended, the lot base64'd into
// token_cipher; key_id = first 8 hex of sha256(raw key). THE KEY NEVER GOES TO FLY: the worker asks /token for a usable token instead of
// decrypting one, so the credential lifecycle (exchange, refresh, revoke) lives in exactly one place and the app secrets never leave
// Supabase. A leaked database backup, or a mis-set RLS policy, yields ciphertext. It does NOT protect against a leaked service-role
// key, which can call /token.
//
// LOGGING. Route names and counts only. Never a token, a cipher, a handle, a URL (a failed fetch's own message can carry one, and the
// Instagram exchange puts the app secret in the query) or a full uuid: creator_id.slice(0, 8) is the house habit.

const SB_URL = Deno.env.get("SUPABASE_URL")!;
// The platform injects the service-role key. `SUPABASE_SERVICE_ROLE_KEY` is the legacy name and is marked deprecated in the dashboard
// in favour of `SUPABASE_SECRET_KEYS`, a JSON dictionary of secret keys — so read the old name first and fall back to the first value
// of the new one. Without this, a project that has dropped the legacy name fails at the first database call with an unauthorised
// error that looks nothing like its cause.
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

/** Every key the worker might legitimately present: the legacy name AND every value of the new dictionary. The worker's key and the
    one serviceKey() picks for outbound calls can be different forms of the same role, and /token must accept either. */
function serviceKeys(): string[] {
  const out: string[] = [];
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) out.push(legacy);
  try {
    const dict = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    for (const v of Object.values(dict)) if (typeof v === "string" && v) out.push(v);
  } catch { /* none */ }
  return out;
}

// The only places a creator's own call may come from, and the only site a redirect ever goes back to. Never echo a caller-supplied URL.
const ORIGINS = ["https://lynxr.io", "http://localhost:8811"];
const SITE = ORIGINS[0];

// Allow-Headers must cover every header a browser caller sends, or the preflight fails and the POST never leaves the page. It once
// listed only authorization + content-type while the app also sent `apikey`, and every live Upgrade click died in the browser
// (billing-checkout, 2026-09-21). apikey and x-client-info are what supabase-js and the app send by habit; allowing them costs nothing.
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": ORIGINS.includes(origin ?? "") ? origin! : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

/** A response with NO CORS headers at all: for the routes a browser has no business reaching. */
const plain = (status: number, body = "") => new Response(body, { status, headers: { "Content-Type": "text/plain" } });

const redirect = (query: string) => new Response(null, { status: 302, headers: { Location: `${SITE}/?insights=${query}` } });

/** What went wrong, WITHOUT the message: a fetch failure's own text can contain the URL, and the Instagram exchange's URL holds the secret. */
const errName = (e: unknown) => (e instanceof Error ? e.name : typeof e);

const env = (k: string, dflt = "") => (Deno.env.get(k) ?? dflt).trim();

const HANDLE_RE = /^[a-z0-9._]{1,30}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;
const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (b: Uint8Array) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Constant-time equality over bytes: an equal-length check, then an XOR loop that never exits early. Never `===` on a secret. */
function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

// ── PostgREST as the service role ─────────────────────────────────────────────────────────────────

/** (status, data) and never a throw on an HTTP error: callers decide what a 404 or a 409 means. */
async function sb(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}) {
  const headers: Record<string, string> = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}` };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.prefer) headers["Prefer"] = init.prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers,
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  let data: unknown = null;
  try { data = await res.json(); } catch { /* an empty body is normal for return=minimal */ }
  return { status: res.status, data: data as any };
}

/** Who is calling. Asking the auth server beats decoding the JWT here: it honours revocation, and there is no signing key to get wrong. */
async function callerFromToken(token: string) {
  const res = await fetch(`${SB_URL}/auth/v1/user`, {
    headers: { apikey: SB_SERVICE, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const u = await res.json();
  return u?.id ? { id: u.id as string, email: (u.email ?? "") as string } : null;
}

const q = (v: string) => encodeURIComponent(v);
const profileWhere = (cid: string, platform: string, handle: string) =>
  `creator_id=eq.${q(cid)}&platform=eq.${q(platform)}&handle=eq.${q(handle)}`;

// ── encryption ────────────────────────────────────────────────────────────────────────────────────

/** The key as raw bytes, or null when INSIGHTS_TOKEN_KEY is missing or is not exactly 32 bytes of base64. */
function rawKey(): Uint8Array | null {
  const v = env("INSIGHTS_TOKEN_KEY");
  if (!v) return null;
  try {
    const k = unb64(v);
    return k.length === 32 ? k : null;
  } catch { return null; }
}
const keyId = async (raw: Uint8Array) => hex(await crypto.subtle.digest("SHA-256", new Uint8Array(raw))).slice(0, 8);
const aesKey = (raw: Uint8Array, use: "encrypt" | "decrypt") =>
  crypto.subtle.importKey("raw", new Uint8Array(raw), { name: "AES-GCM" }, false, [use]);

async function encrypt(plain: string, raw: Uint8Array): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, await aesKey(raw, "encrypt"), enc.encode(plain)));
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce, 0);
  out.set(ct, nonce.length);
  return b64(out);
}

async function decrypt(cipher: string, raw: Uint8Array): Promise<string> {
  const all = unb64(cipher);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await aesKey(raw, "decrypt"), all.slice(12));
  return new TextDecoder().decode(pt);
}

// ── the platforms ─────────────────────────────────────────────────────────────────────────────────

const igRedirectUri = () => env("IG_REDIRECT_URI") || `${SB_URL}/functions/v1/insights-connect/ig`;
const igLogin = () => instagramLogin({appId: env("IG_APP_ID"), appSecret: env("IG_APP_SECRET"), redirectUri: igRedirectUri()});
const ttRedirectUri = () => env("TT_REDIRECT_URI") || `${SB_URL}/functions/v1/insights-connect/tt`;

// UNVERIFIED defaults (see the header): the owner records the real values from the TikTok developer portal and sets the secrets.
const ttRefreshUrl = () => env("TT_REFRESH_URL", "https://business-api.tiktok.com/open_api/v1.3/tt_user/oauth2/refresh_token/");
const ttScopes = () => env("TT_SCOPES");   // NO DEFAULT, on purpose
const ttCredentials = () => tiktokCredentials(name => Deno.env.get(name));
const ttDisplay = () => tiktokDisplay({...ttCredentials(), scopes: ttScopes(), redirectUri: ttRedirectUri()});
const ttConfigured = () => { try { if (env("TT_API_MODE") !== "display_v2" || !rawKey()) return false; ttDisplay(); return true; } catch { return false; } };
const ttAuthErrors = () => new Set(env("TT_AUTH_ERROR_CODES").split(",").map((s) => s.trim()).filter(Boolean));

/** Which platforms are offered right now: lynxr_ops key 'insights.platforms'. Anything unreadable is "not offered". */
async function offered(platform: string): Promise<boolean> {
  const { status, data } = await sb(`lynxr_ops?key=eq.insights.platforms&select=value`);
  if (status !== 200 || !Array.isArray(data)) return false;
  return data[0]?.value?.[platform] === true;
}

// ── (a) POST / — start a connect ──────────────────────────────────────────────────────────────────

async function start(req: Request, origin: string | null) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "unauthenticated" }, 401, origin);
  const caller = await callerFromToken(token);
  if (!caller) return json({ error: "unauthenticated" }, 401, origin);

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action ?? "");
  if (!["start", "sync", "disconnect"].includes(action)) return json({ error: "unknown_action" }, 400, origin);
  const platform = String(body.platform ?? "");
  const handle = String(body.handle ?? "");
  // Allow-lists, before any query: nothing a caller sends reaches the database unvalidated.
  if (platform !== "instagram" && platform !== "tiktok") return json({ error: "unknown_platform" }, 400, origin);
  if (!HANDLE_RE.test(handle)) return json({ error: "bad_handle" }, 400, origin);
  if (action === "disconnect") return await disconnectDisplay(caller.id, platform, handle, origin);
  if (action === "sync") return await syncDisplay(caller.id, token, platform, handle, origin);

  // The browser also hides the button when this is false; this is the gate, not the path.
  if (!(await offered(platform))) return json({ error: "not_offered" }, 409, origin);

  // A verified profile only: connecting an unverified handle would let someone attach a token to a username they have not proved is theirs.
  const prof = await sb(`lynxr_profiles?${profileWhere(caller.id, platform, handle)}&verified_at=not.is.null&select=handle`);
  if (prof.status !== 200 || !Array.isArray(prof.data) || prof.data.length === 0) return json({ error: "not_verified" }, 409, origin);

  // Refuse BEFORE the state is written and before anything is built, so a half-configured platform can never be started.
  if (platform === "instagram") {
    try { if (!rawKey()) throw new InstagramFailure("configuration"); igLogin(); }
    catch { console.error("start: Instagram configuration incomplete"); return json({error: "not_configured"}, 409, origin); }
  }
  if (platform === "tiktok" && !ttConfigured()) { console.error("start: tiktok not configured"); return json({ error: "not_configured" }, 409, origin); }

  const state = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  {
    const cancelled = await sb(`lynxr_oauth_states?${profileWhere(caller.id, platform, handle)}`, {method: "DELETE"});
    if (cancelled.status < 200 || cancelled.status >= 300) return json({error: "not_ready"}, 503, origin);
  }
  // The table cleans itself: this creator's expired rows go before the new one is written.
  await sb(`lynxr_oauth_states?creator_id=eq.${q(caller.id)}&expires_at=lt.${q(new Date(now).toISOString())}`, { method: "DELETE" });
  const ins = await sb("lynxr_oauth_states", {
    method: "POST", prefer: "return=minimal",
    body: { state, creator_id: caller.id, platform, handle, provider_api: platform === "tiktok" ? DISPLAY_API : "instagram_graph_v25", expires_at: new Date(now + 10 * 60_000).toISOString() },
  });
  if (ins.status < 200 || ins.status >= 300) {
    console.error("start: state insert failed", ins.status);   // 404 here means supabase/platform_insights.sql was never run
    return json({ error: "not_ready" }, 503, origin);
  }

  let url: string;
  if (platform === "instagram") url = igLogin().authorizationUrl(state);
  else url = ttDisplay().authorizationUrl(state);
  console.log("start", platform, caller.id.slice(0, 8));
  return json({ url }, 200, origin);
}

// ── (b)/(c) the redirect URIs ─────────────────────────────────────────────────────────────────────

/** Look the state up AND delete it in the same request: single use is what makes the callback CSRF-safe. null = unknown, used, or malformed. */
async function takeState(state: string, platform: string) {
  if (!STATE_RE.test(state)) return null;
  const r = await sb(`lynxr_oauth_states?state=eq.${q(state)}`, { method: "DELETE", prefer: "return=representation" });
  const row = r.status === 200 && Array.isArray(r.data) ? r.data[0] : null;
  if (!row || row.platform !== platform) return null;
  if (!(Date.parse(row.expires_at) > Date.now())) return null;
  return row as { creator_id: string; platform: string; handle: string; provider_api?: string };
}

async function claimConnectState(state: string, platform: "tiktok" | "instagram", providerApi: string) {
  if (!STATE_RE.test(state)) return null;
  const claim = crypto.randomUUID();
  const result = await sb(`lynxr_oauth_states?state=eq.${q(state)}&platform=eq.${platform}&provider_api=eq.${providerApi}&claim_id=is.null&expires_at=gt.${q(new Date().toISOString())}`, {
    method: "PATCH", prefer: "return=representation", body: {claim_id: claim},
  });
  const row = result.status === 200 && Array.isArray(result.data) && result.data.length === 1 ? result.data[0] : null;
  if (!row || row.claim_id !== claim || row.provider_api !== providerApi || row.platform !== platform || !UUID_RE.test(row.creator_id) || !HANDLE_RE.test(row.handle)) return null;
  return row as {state: string; claim_id: string; creator_id: string; platform: string; handle: string; provider_api: string};
}

async function igCallback(url: URL) {
  const state = url.searchParams.get("state") ?? "";
  if (url.searchParams.has("error")) {
    await takeState(state, "instagram");
    return redirect("cancelled");
  }
  const code = (url.searchParams.get("code") ?? "").replace(/#_$/, "");
  if (!code || !state) return redirect("failed");
  const st = await claimConnectState(state, "instagram", INSTAGRAM_API);
  if (!st) return redirect("failed");
  try {
    const key = rawKey();
    if (!key) throw new InstagramFailure("configuration");
    const grant = await igLogin().exchange(code, st.handle);
    const saved = await sb("rpc/complete_insights_connect", {method: "POST", body: {
      p_state: st.state, p_claim: st.claim_id, p_api: INSTAGRAM_API,
      p_fields: {platform_user_id: grant.appScopedId, subject_hash: await metaSubjectHash(env("IG_APP_ID"), grant.appScopedId, key), token_cipher: await encrypt(grant.accessToken, key),
        refresh_cipher: null, refresh_expires_at: null, key_id: "instagram-v25:" + await keyId(key),
        scopes: grant.scopes.join(","), expires_at: grant.expiresAt},
    }});
    if (saved.status !== 200 || saved.data !== true) throw new InstagramFailure("unavailable");
    return redirect("connected&platform=instagram");
  } catch (e) {
    // Never revoke a different/newer authorization as callback cleanup.
    try { await sb(`lynxr_oauth_states?state=eq.${q(st.state)}&claim_id=eq.${q(st.claim_id)}`, {method: "DELETE"}); } catch { /* Already claimed: cannot replay even if cleanup is unavailable. */ }
    console.warn("ig callback refused", e instanceof InstagramFailure ? e.kind : "unavailable");
    return redirect(e instanceof InstagramFailure && e.kind === "scope" ? "no_scope" : "failed");
  }
}

/** Official Login Kit Web callback. State, scopes and BOTH identity fields must
 * be confirmed before encrypted persistence. This is not native SDK acceptance. */
async function ttCallback(url: URL) {
  const state = url.searchParams.get("state") ?? "";
  if (url.searchParams.get("error")) {
    await takeState(state, "tiktok");
    return redirect("cancelled");
  }
  const code = url.searchParams.get("code") ?? "";
  if (!code || !state) return redirect("failed");
  const st = await claimConnectState(state, "tiktok", DISPLAY_API);
  if (!st || st.provider_api !== DISPLAY_API || !ttConfigured()) return redirect("failed");
  const key = rawKey()!;
  const api = ttDisplay(); let grant: DisplayGrant | null = null;
  try {
    grant = await api.exchange(code);
    await api.identity(grant, st.handle);
    const fields = {
      platform_user_id: grant.openId,
      token_cipher: await encrypt(grant.accessToken, key), refresh_cipher: await encrypt(grant.refreshToken, key),
      key_id: "display-v2:" + await keyId(key), scopes: grant.scopes.join(","),
      expires_at: grant.expiresAt, refresh_expires_at: grant.refreshExpiresAt,
    };
    const stored = await sb("rpc/complete_display_connect", {method: "POST", body: {p_state: st.state, p_claim: st.claim_id, p_fields: fields}});
    if (stored.status !== 200 || stored.data !== true) throw new TikTokFailure("unavailable");
    return redirect("connected&platform=tiktok");
  } catch (e) {
    // Revocation disconnects the app from the provider account, not just this
    // local attempt. A newer connect (or a committed RPC whose response was
    // lost) may already own that authorization. Never revoke it as callback
    // cleanup. Unpersisted credentials are discarded; explicit Disconnect owns
    // remote revocation, and a failed callback does not claim it happened.
    console.warn("tt callback refused", e instanceof TikTokFailure ? e.kind : "unavailable");
    return redirect(e instanceof TikTokFailure && e.kind === "scope" ? "no_scope" : "failed");
  }
}

// ── (d) POST /token — the worker's only door ──────────────────────────────────────────────────────

function isService(req: Request): boolean {
  const presented = enc.encode((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  let match = false;
  for (const k of serviceKeys()) if (safeEqual(presented, enc.encode(k))) match = true;   // no early exit between candidates
  return match;
}

async function revoke(cid: string, platform: string, handle: string) {
  return await sb("rpc/revoke_insights", { method: "POST", body: { p_creator: cid, p_platform: platform, p_handle: handle } });
}

async function revokeRevision(cid: string, platform: string, handle: string, revision: string, before: string | null = null) {
  return await sb("rpc/revoke_insights_revision", {method: "POST", body: {
    p_creator: cid, p_platform: platform, p_handle: handle, p_revision: revision, p_before: before,
  }});
}

async function tokenRoute(req: Request) {
  // Anything that fails the bearer check is a plain 404 with no CORS headers at all: a browser cannot discover this route exists.
  if (req.method !== "POST" || !isService(req)) return plain(404, "not found");
  const body = await req.json().catch(() => ({}));
  const cid = String(body?.creator_id ?? ""), platform = String(body?.platform ?? ""), handle = String(body?.handle ?? "");
  if (!UUID_RE.test(cid) || (platform !== "instagram" && platform !== "tiktok") || !HANDLE_RE.test(handle)) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const reply = (b: unknown, status: number) => Response.json(b, { status });   // JSON, deliberately without CORS

  const got = await sb(`lynxr_platform_tokens?${profileWhere(cid, platform, handle)}&select=*`);
  if (got.status !== 200 || !Array.isArray(got.data)) return reply({ error: "transient" }, 503);
  const row = got.data[0];
  if (!row) return reply({ error: "no_token" }, 404);
  if (row.status === "needs_reconnect") return reply({ error: "needs_reconnect" }, 409);
  if (row.provider_api === DISPLAY_API) {
    // Old watch-time workers must never send a Display token to Business API.
    if (platform !== "tiktok" || body.provider_api !== DISPLAY_API) return reply({error: "unsupported_provider"}, 409);
    return await displayToken(cid, handle, row);
  }

  if (platform === "instagram" && row.provider_api === INSTAGRAM_API && body.provider_api !== INSTAGRAM_API)
    return reply({error: "unsupported_provider"}, 409);
  const key = rawKey();
  if (!key) { console.error("token: INSIGHTS_TOKEN_KEY missing or not 32 bytes"); return reply({ error: "no_key" }, 500); }
  // A mis-set secret must be fixable by fixing the secret, not by making every creator reconnect: the row is NOT deleted.
  const expectedKeyId = (platform === "instagram" && row.provider_api === INSTAGRAM_API ? "instagram-v25:" : "") + await keyId(key);
  if (row.key_id !== expectedKeyId) { console.error("token: key_id mismatch (INSIGHTS_TOKEN_KEY changed?)"); return reply({ error: "key_rotated" }, 409); }
  let access: string;
  let refreshTok: string | null = null;
  try {
    access = await decrypt(row.token_cipher, key);
    if (row.refresh_cipher) refreshTok = await decrypt(row.refresh_cipher, key);
  } catch { console.error("token: could not decrypt a stored token"); return reply({ error: "key_rotated" }, 409); }

  let expiresAt: string | null = row.expires_at ?? null;
  // The worker passes its own INSIGHTS_REFRESH_BEFORE_DAYS in the body (service role only, so it is trusted, but still bounded).
  const asked = Number(body?.refresh_before_days);
  const days = (asked >= 1 && asked <= 50 ? asked : Number(env("INSIGHTS_REFRESH_BEFORE_DAYS", "10"))) || 10;
  if (platform === "instagram") return await instagramToken(cid, handle, row, key, access, days);
  if (!UUID_RE.test(row.grant_revision)) return reply({error: "incompatible_grant"}, 409);
  const legacyPath = `lynxr_platform_tokens?${profileWhere(cid, platform, handle)}&grant_revision=eq.${q(row.grant_revision)}`;
  if (row.refresh_state === "refreshing" && Date.parse(row.refresh_started_at)<Date.now()-120000) {
    await sb(legacyPath + "&refresh_state=eq.refreshing&refresh_attempt=eq." + q(row.refresh_attempt), {method: "PATCH", body: {refresh_state: "uncertain",status: "needs_reconnect"}});
    return reply({error: "needs_reconnect"}, 409);
  }
  if (row.refresh_state !== "idle") return reply({error: row.refresh_state === "uncertain" ? "needs_reconnect" : "refresh_in_progress"}, 409);
  const soon = expiresAt !== null && Date.parse(expiresAt) - Date.now() < days * 86400_000;
  if (soon) {
    const attempt = crypto.randomUUID();
    const claim = await sb(legacyPath + "&refresh_state=eq.idle&status=eq.active", {method: "PATCH", prefer: "return=representation",
      body: {refresh_state: "refreshing", refresh_attempt: attempt, refresh_started_at: new Date().toISOString()}});
    if (claim.status !== 200 || !Array.isArray(claim.data) || claim.data.length !== 1) return reply({error: "refresh_in_progress"}, 503);
    const claimed = legacyPath + "&refresh_attempt=eq." + q(attempt);

    let result: { token: string; refresh?: string | null; expires: string | null } | "permanent" | "transient";
    try {
      result = await refreshTikTok(refreshTok);
    } catch (e) { console.warn("token: refresh call failed", errName(e)); result = "transient"; }
    if (result === "permanent") {
      // The privacy policy's "lynxr's next request fails and we delete the dead token": kept here, by the one function that deletes.
      const removed = await revokeRevision(cid, platform, handle, row.grant_revision);
      return removed.status === 200 && removed.data === 1 ? reply({error: "needs_reconnect"}, 409) : reply({error: "grant_changed"}, 503);
    }
    if (result === "transient") {
      await sb(claimed, {method: "PATCH", body: {refresh_state: "uncertain", status: "needs_reconnect"}});
      return reply({error: "needs_reconnect"}, 409);
    }
    access = result.token;
    expiresAt = result.expires;
    const revision = crypto.randomUUID();
    const patch: Record<string, unknown> = {
      grant_revision: revision, refresh_state: "idle", refresh_attempt: null, refresh_started_at: null,
      token_cipher: await encrypt(result.token, key), key_id: await keyId(key), expires_at: result.expires,
      refreshed_at: new Date().toISOString(),
    };
    if (result.refresh) patch.refresh_cipher = await encrypt(result.refresh, key);
    const saved = await sb(claimed, {method: "PATCH", prefer: "return=representation", body: patch});
    if (saved.status !== 200 || !Array.isArray(saved.data) || saved.data.length !== 1 || saved.data[0].grant_revision !== revision) {
      await sb(claimed, {method: "PATCH", body: {refresh_state: "uncertain", status: "needs_reconnect"}});
      return reply({error: "grant_changed_or_save_uncertain"}, 503);
    }
    row.grant_revision = revision;
  }
  return reply({ access_token: access, platform_user_id: row.platform_user_id, expires_at: expiresAt, provider_api: row.provider_api ?? null, grant_revision: row.grant_revision }, 200);
}

const grantPath = (cid: string, handle: string, revision: string) => `lynxr_platform_tokens?${profileWhere(cid, "tiktok", handle)}&grant_revision=eq.${q(revision)}`;
async function displayGrant(row: any, key: Uint8Array): Promise<DisplayGrant> {
  if (row.provider_api !== DISPLAY_API || !UUID_RE.test(row.grant_revision) || row.key_id !== "display-v2:" + await keyId(key) || typeof row.scopes !== "string" || row.scopes.length > 500 || typeof row.platform_user_id !== "string" || !row.platform_user_id || row.platform_user_id.length > 64 || !Number.isFinite(Date.parse(row.expires_at)) || !Number.isFinite(Date.parse(row.refresh_expires_at))) throw new TikTokFailure("incompatible");
  return {accessToken: await decrypt(row.token_cipher, key), refreshToken: await decrypt(row.refresh_cipher, key), openId: row.platform_user_id,
    scopes: row.scopes.split(",").map((s: string) => s.trim()), expiresAt: row.expires_at, refreshExpiresAt: row.refresh_expires_at};
}
async function displayToken(cid: string, handle: string, row: any): Promise<Response> {
  const reply = (body: unknown, status: number) => Response.json(body, {status});
  const key = rawKey();
  if (!key || !ttConfigured()) return reply({error: "not_configured"}, 503);
  let grant: DisplayGrant;
  try { grant = await displayGrant(row, key); } catch { return reply({error: "key_or_grant_incompatible"}, 409); }
  const path = grantPath(cid, handle, row.grant_revision);
  const markUncertain = async () => {
    await sb(path + "&status=eq.active", {method: "PATCH", prefer: "return=minimal", body: {refresh_state: "uncertain", status: "needs_reconnect"}});
  };
  if (row.refresh_state !== "idle") {
    const elapsed = Date.now() - Date.parse(row.refresh_started_at);
    if (row.refresh_state === "uncertain" || !Number.isFinite(elapsed) || elapsed > 120000) {
      await markUncertain(); return reply({error: "needs_reconnect"}, 409);
    }
    return reply({error: "refresh_in_progress"}, 503);
  }
  if (Date.parse(grant.expiresAt) - Date.now() < 120000) {
    if (Date.parse(grant.refreshExpiresAt) <= Date.now()) { await markUncertain(); return reply({error: "needs_reconnect"}, 409); }
    const attempt = crypto.randomUUID();
    const claim = await sb(path + "&status=eq.active&refresh_state=eq.idle", {method: "PATCH", prefer: "return=representation", body: {refresh_state: "refreshing", refresh_attempt: attempt, refresh_started_at: new Date().toISOString()}});
    if (claim.status !== 200 || !Array.isArray(claim.data) || claim.data.length !== 1) return reply({error: "refresh_in_progress"}, 503);
    const claimed = path + "&status=eq.active&refresh_state=eq.refreshing&refresh_attempt=eq." + q(attempt);
    try {
      const next = await ttDisplay().refresh(grant);
      const revision = crypto.randomUUID();
      const saved = await sb(claimed, {method: "PATCH", prefer: "return=representation", body: {
        token_cipher: await encrypt(next.accessToken, key), refresh_cipher: await encrypt(next.refreshToken, key),
        expires_at: next.expiresAt, refresh_expires_at: next.refreshExpiresAt, scopes: next.scopes.join(","),
        grant_revision: revision, refreshed_at: new Date().toISOString(), refresh_state: "idle", refresh_attempt: null, refresh_started_at: null,
      }});
      if (saved.status !== 200 || !Array.isArray(saved.data) || saved.data.length !== 1 || saved.data[0].grant_revision !== revision) {
        await sb(claimed, {method: "PATCH", body: {refresh_state: "uncertain", status: "needs_reconnect"}});
        return reply({error: "grant_changed_or_save_uncertain"}, 503);
      }
      row = saved.data[0]; grant = next;
    } catch (e) {
      // A rotating refresh is sent ONCE. A lost response is not a retry license.
      if (e instanceof TikTokFailure && ["expired", "denied"].includes(e.kind) && !e.uncertain) {
        await sb(claimed, {method: "DELETE", prefer: "return=minimal"});
      } else {
        await sb(claimed, {method: "PATCH", prefer: "return=minimal", body: {refresh_state: "uncertain", status: "needs_reconnect"}});
      }
      return reply({error: "needs_reconnect"}, 409);
    }
  }
  return reply({access_token: grant.accessToken, platform_user_id: grant.openId, expires_at: grant.expiresAt, scopes: grant.scopes, provider_api: DISPLAY_API, grant_revision: row.grant_revision}, 200);
}

async function syncDisplay(cid: string, bearer: string, platform: string, handle: string, origin: string | null) {
  if (platform !== "tiktok" || !ttConfigured()) return json({error: "not_configured"}, 409, origin);
  const got = await sb(`lynxr_platform_tokens?${profileWhere(cid, platform, handle)}&select=*`);
  const row = got.status === 200 && Array.isArray(got.data) ? got.data[0] : null;
  if (!row || row.provider_api !== DISPLAY_API || row.status !== "active") return json({error: "needs_reconnect"}, 409, origin);
  const usable = await displayToken(cid, handle, row);
  if (usable.status !== 200) return json({error: "needs_reconnect_or_retry"}, usable.status, origin);
  const current = await usable.json();
  // Never re-label a cached timestamp as a fresh observation.
  const age = Date.now() - Date.parse(row.provider_snapshot?.observedAt);
  if (row.provider_snapshot && row.grant_revision === current.grant_revision && age >= 0 && age < 60000) return json({ok: true, cached: true}, 200, origin);
  const grant: DisplayGrant = {accessToken: current.access_token, openId: current.platform_user_id, scopes: current.scopes, expiresAt: current.expires_at, refreshToken: "", refreshExpiresAt: ""};
  try {
    const snapshot = await ttDisplay().snapshot(grant, handle);
    const caller = await callerFromToken(bearer);
    if (caller?.id !== cid) return json({error: "unauthenticated"}, 401, origin);
    const profile = await sb(`lynxr_profiles?${profileWhere(cid, platform, handle)}&verified_at=not.is.null&select=handle`);
    if (profile.status !== 200 || !Array.isArray(profile.data) || profile.data.length !== 1) return json({error: "not_verified"}, 409, origin);
    const saved = await sb(grantPath(cid, handle, current.grant_revision) + "&status=eq.active&refresh_state=eq.idle", {method: "PATCH", prefer: "return=representation", body: {provider_snapshot: snapshot, last_poll_at: snapshot.observedAt}});
    if (saved.status !== 200 || !Array.isArray(saved.data) || saved.data.length !== 1) return json({error: "grant_changed_or_save_uncertain"}, 409, origin);
    return json({ok: true, cached: false}, 200, origin);
  } catch (e) {
    if (e instanceof TikTokFailure && ["identity", "expired", "denied"].includes(e.kind)) {
      await sb(grantPath(cid, handle, current.grant_revision), {method: "PATCH", body: {status: "needs_reconnect", provider_snapshot: null}});
    }
    return json({error: "sync_unavailable"}, 503, origin);
  }
}

async function disconnectDisplay(cid: string, platform: string, handle: string, origin: string | null) {
  if (platform !== "tiktok") return json({error: "unsupported_provider"}, 409, origin);
  const got = await sb(`lynxr_platform_tokens?${profileWhere(cid, platform, handle)}&select=*`);
  if (got.status !== 200 || !Array.isArray(got.data)) return json({error: "unavailable"}, 503, origin);
  const row = got.data[0];
  // Cancel pending callbacks and erase local evidence first. Remote revocation
  // is a separate honest outcome; no secret is kept merely to retry it later.
  const removed = await revoke(cid, platform, handle);
  if (removed.status !== 200) return json({error: "deletion_unconfirmed"}, 503, origin);
  let remote = "unconfirmed";
  if (row?.provider_api === DISPLAY_API && rawKey() && ttConfigured()) {
    try { await ttDisplay().revoke(await displayGrant(row, rawKey()!)); remote = "confirmed"; } catch { /* Retain no token or raw error. */ }
  }
  return json({ok: true, localRemoved: true, remoteRevocation: remote}, 200, origin);
}

/** Revision-fenced Instagram refresh. Never return a token before its encrypted
 * persistence is confirmed, and never let an old failure delete a newer grant. */
async function instagramToken(cid: string, handle: string, row: any, key: Uint8Array, access: string, days: number) {
  const reply = (body: unknown, status: number) => Response.json(body, {status});
  if (!UUID_RE.test(row.grant_revision) || row.provider_api != null && row.provider_api !== INSTAGRAM_API ||
      !/^[0-9]{1,32}$/.test(row.platform_user_id) || !Number.isFinite(Date.parse(row.expires_at)) ||
      !Number.isFinite(Date.parse(row.refreshed_at ?? row.connected_at))) return reply({error: "incompatible_grant"}, 409);
  const path = `lynxr_platform_tokens?${profileWhere(cid, "instagram", handle)}&grant_revision=eq.${q(row.grant_revision)}`;
  const uncertain = async (where: string) => {
    await sb(where, {method: "PATCH", body: {refresh_state: "uncertain", status: "needs_reconnect"}});
  };
  if (row.refresh_state === "uncertain") return reply({error: "needs_reconnect"}, 409);
  if (row.refresh_state === "refreshing") {
    if (Date.parse(row.refresh_started_at) < Date.now() - 120000) {
      await uncertain(path + "&refresh_state=eq.refreshing&refresh_attempt=eq." + q(row.refresh_attempt));
      return reply({error: "needs_reconnect"}, 409);
    }
    return reply({error: "refresh_in_progress"}, 503);
  }
  if (row.refresh_state !== "idle") return reply({error: "incompatible_grant"}, 409);
  if (Date.parse(row.expires_at) <= Date.now()) {
    const removed = await revokeRevision(cid, "instagram", handle, row.grant_revision);
    return removed.status === 200 && removed.data === 1
      ? reply({error: "needs_reconnect"}, 409) : reply({error: "grant_changed"}, 503);
  }
  const soon = Date.parse(row.expires_at) - Date.now() < days * 86400_000;
  const oldEnough = Date.now() - Date.parse(row.refreshed_at ?? row.connected_at) >= 86400_000;
  if (soon && oldEnough) {
    const attempt = crypto.randomUUID();
    const claim = await sb(path + "&status=eq.active&refresh_state=eq.idle", {method: "PATCH", prefer: "return=representation",
      body: {refresh_state: "refreshing", refresh_attempt: attempt, refresh_started_at: new Date().toISOString()}});
    if (claim.status !== 200 || !Array.isArray(claim.data) || claim.data.length !== 1) return reply({error: "refresh_in_progress"}, 503);
    const claimed = path + "&status=eq.active&refresh_state=eq.refreshing&refresh_attempt=eq." + q(attempt);
    try {
      const next = await igLogin().refresh(access), revision = crypto.randomUUID();
      const saved = await sb(claimed, {method: "PATCH", prefer: "return=representation", body: {
        token_cipher: await encrypt(next.accessToken, key), expires_at: next.expiresAt, key_id: "instagram-v25:" + await keyId(key), provider_api: INSTAGRAM_API,
        grant_revision: revision, refreshed_at: new Date().toISOString(), refresh_state: "idle", refresh_attempt: null, refresh_started_at: null,
      }});
      if (saved.status !== 200 || !Array.isArray(saved.data) || saved.data.length !== 1 || saved.data[0].grant_revision !== revision) {
        await uncertain(claimed); return reply({error: "grant_changed_or_save_uncertain"}, 503);
      }
      return reply({access_token: next.accessToken, platform_user_id: row.platform_user_id, expires_at: next.expiresAt, provider_api: INSTAGRAM_API, grant_revision: revision}, 200);
    } catch (e) {
      if (e instanceof InstagramFailure && ["expired", "denied"].includes(e.kind) && !e.uncertain) {
        const removed = await revokeRevision(cid, "instagram", handle, row.grant_revision);
        return removed.status === 200 && removed.data === 1
          ? reply({error: "needs_reconnect"}, 409) : reply({error: "grant_changed"}, 503);
      }
      if (e instanceof InstagramFailure && ["unavailable", "configuration"].includes(e.kind) && !e.uncertain) {
        await sb(claimed, {method: "PATCH", body: {refresh_state: "idle", refresh_attempt: null, refresh_started_at: null}});
        return reply({error: "transient"}, 503);
      }
      await uncertain(claimed);
      return reply({error: "needs_reconnect"}, 409);
    }
  }
  return reply({access_token: access, platform_user_id: row.platform_user_id, expires_at: row.expires_at, provider_api: row.provider_api ?? null, grant_revision: row.grant_revision}, 200);
}

/** UNVERIFIED (plan, assumption 3). Only the response codes listed in TT_AUTH_ERROR_CODES are ever read as "dead for good". */
async function refreshTikTok(refresh: string | null) {
  if (!refresh) return "transient" as const;
  let credentials: ReturnType<typeof ttCredentials>;
  try { credentials=ttCredentials(); } catch { return "transient" as const; }
  const r = await fetch(ttRefreshUrl(), {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    redirect: "error", signal: AbortSignal.timeout(15000), cache: "no-store",
    body: new URLSearchParams({
      client_key: credentials.clientKey, client_secret: credentials.clientSecret, grant_type: "refresh_token", refresh_token: refresh,
    }),
  });
  const j = await r.json().catch(() => null);
  if (r.ok && j?.code === 0 && j?.data?.access_token) {
    const d = j.data;
    return {
      token: String(d.access_token), refresh: d.refresh_token ? String(d.refresh_token) : null,
      expires: d.expires_in ? new Date(Date.now() + Number(d.expires_in) * 1000).toISOString() : null,
    };
  }
  if (r.status < 500 && ttAuthErrors().has(String(j?.code))) return "permanent" as const;
  return "transient" as const;
}

// ── (e) POST /ig-deauth — Meta's deauthorize callback ─────────────────────────────────────────────

const privacyHeaders = {
  "Cache-Control":"no-store", "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff",
  "Content-Security-Policy":"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};
const privacyJson = (body: unknown, status = 200) => Response.json(body, {status, headers:privacyHeaders});
const privacyPage = (status: number, body: string) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lynxr data deletion</title><main>${body}</main></html>`,
  {status, headers:{...privacyHeaders,"Content-Type":"text/html; charset=utf-8"}});
function validDeletionReceipt(value: any): value is {status:"completed"; completedAt:string; expiresAt:string} {
  return value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).sort().join(",")==="completedAt,expiresAt,status" && value.status==="completed" &&
    [value.completedAt,value.expiresAt].every(d=>typeof d==="string" && d.length<=40 && Number.isFinite(Date.parse(d))) &&
    Date.parse(value.completedAt)<=Date.now()+300000 && Date.parse(value.expiresAt)>Date.now() && Date.parse(value.expiresAt)>Date.parse(value.completedAt);
}
async function igPrivacy(req: Request, deletion: boolean) {
  if (req.method !== "POST") return privacyJson({error:"method"},405);
  try {
    const event = await readMetaPrivacyEvent(req, env("IG_APP_ID"), env("IG_APP_SECRET"), rawKey());
    // Construct only from the trusted project URL, never incoming Host headers.
    const base = new URL(SB_URL);
    if (base.protocol!=="https:" || base.username || base.password || base.pathname!=="/" || base.search || base.hash) return privacyJson({error:"unavailable"},503);
    const result = await sb(deletion ? "rpc/complete_meta_deletion" : "rpc/record_meta_disconnect", {method:"POST",body:{
      p_subject:event.subjectHash,p_user:event.appScopedId,p_before:event.before,
      ...(deletion ? {p_request:event.requestHash,p_code:event.codeHash} : {}),
    }});
    if (result.status!==200 || (deletion ? !validDeletionReceipt(result.data) : !Number.isInteger(result.data) || result.data<0)) return privacyJson({error:"unavailable"},503);
    if (!deletion) return privacyJson({});
    const url = new URL("/functions/v1/insights-connect/ig-deletion-status",base);
    url.searchParams.set("code",event.confirmationCode);
    return privacyJson({url:url.href,confirmation_code:event.confirmationCode});
  } catch (error) {
    if (error instanceof MetaPrivacyFailure && error.kind==="invalid") {
      // Preserve Meta deauthorization's existing empty acknowledgement for invalid
      // messages. A deletion request needs an explicit failure, never a receipt.
      if (!deletion) { console.warn("ig-deauth: signature did not verify"); return new Response("",{status:200,headers:privacyHeaders}); }
      return privacyJson({error:"invalid_request"},400);
    }
    return privacyJson({error:"unavailable"},503);
  }
}
async function igDeletionStatus(req: Request) {
  if (req.method!=="GET") return privacyPage(405,"<h1>Method not supported</h1>");
  const codes = new URL(req.url).searchParams.getAll("code");
  const missing = () => privacyPage(404,"<h1>Receipt unavailable</h1><p>This receipt is invalid or has expired. Contact support@lynxr.io for help.</p>");
  if (codes.length!==1) return missing();
  const hash = await metaCodeHash(codes[0]); if (!hash) return missing();
  try {
    const result = await sb("rpc/meta_deletion_status",{method:"POST",body:{p_code:hash}});
    if (result.status!==200) return privacyPage(503,"<h1>Temporarily unavailable</h1><p>Please try again later.</p>");
    if (result.data===null) return missing();
    if (!validDeletionReceipt(result.data)) return privacyPage(503,"<h1>Temporarily unavailable</h1><p>Please try again later.</p>");
    // ISO serialization, rather than interpolation of database strings, prevents
    // stored markup. No user identity, counts, code or request digest is rendered.
    const completed = new Date(result.data.completedAt).toISOString(), expires = new Date(result.data.expiresAt).toISOString();
    return privacyPage(200,`<h1>Instagram connection data deleted</h1><p>Completed: <time>${completed}</time>.</p><p>The matching Instagram connection credentials, private insights, associated processing identifiers and derived watch summaries were removed. An authorization explicitly started after this request can connect again.</p><p>This request does not delete your separate Lynxr account, independently submitted public tracking, or local Studio recordings. Use Lynxr account settings for account deletion.</p><p>This receipt expires on <time>${expires}</time>. Contact support@lynxr.io for help.</p>`);
  } catch { return privacyPage(503,"<h1>Temporarily unavailable</h1><p>Please try again later.</p>"); }
}

// ── routing ───────────────────────────────────────────────────────────────────────────────────────

/** The path after the function name, with no trailing slash ("/" for the bare function). Supabase may or may not keep the function name
    in the pathname, so both /insights-connect/ig and /ig route the same. */
function routeOf(href: string): string {
  const p = new URL(href).pathname.replace(/\/+$/, "");
  const i = p.lastIndexOf("/insights-connect");
  const rest = i >= 0 ? p.slice(i + "/insights-connect".length) : p;
  return rest === "" ? "/" : rest;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const route = routeOf(req.url);
  try {
    if (route === "/token") return await tokenRoute(req);
    if (route === "/ig-deauth") return await igPrivacy(req, false);
    if (route === "/ig-delete") return await igPrivacy(req, true);
    if (route === "/ig-deletion-status") return await igDeletionStatus(req);
    if (route === "/ig") return req.method === "GET" ? await igCallback(new URL(req.url)) : plain(405);
    if (route === "/tt") return req.method === "GET" ? await ttCallback(new URL(req.url)) : plain(405);
    if (route === "/") {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
      if (req.method !== "POST") return json({ error: "method" }, 405, origin);
      return await start(req, origin);
    }
    return plain(404, "not found");
  } catch (e) {
    console.error("insights error", route, errName(e));
    // A redirect route must still land the browser somewhere sensible; every other route answers a bare 500.
    if (route === "/ig" || route === "/tt") return redirect("failed");
    return route === "/" ? json({ error: "server" }, 500, origin) : plain(500);
  }
});
