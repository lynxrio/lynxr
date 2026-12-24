// instagram-unified — Meta Instagram API with Unified Login (Facebook Login for Business).
// Additive standalone Edge Function: does NOT alter TikTok Display v2 (`insights-connect`).
//
// DEPLOY: Verify JWT: OFF (OAuth redirect GET /callback carries no JWT).
// SECRETS:
//   META_APP_ID, META_APP_SECRET, META_UNIFIED_CONFIG_ID  (Meta Business App)
//   META_REDIRECT_URI (optional; defaults to <SUPABASE_URL>/functions/v1/instagram-unified/callback)
//   INSIGHTS_TOKEN_KEY (32-byte base64 AES-256-GCM key, shared server-side vault key)
//
// ROUTES:
//   POST /start       authenticated creator → { url } (persists single-use state in lynxr_oauth_states)
//   GET  /callback    Meta OAuth redirect → exchanges code, discovers accounts, stores encrypted token
//   POST /accounts    authenticated creator → lists owner's connected IG accounts (no tokens)
//   POST /switch      authenticated creator → sets active IG account for owner
//   POST /disconnect  authenticated creator → deletes owner's IG account & encrypted token

import {
  instagramUnifiedLogin,
  InstagramUnifiedFailure,
  UNIFIED_API_FAMILY,
} from "../_shared/instagram-unified.ts";

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ORIGINS = ["https://lynxr.io", "http://localhost:8811"];
const SITE = ORIGINS[0];
const STATE_RE = /^[A-Za-z0-9_-]{32,128}$/;
const IG_ID_RE = /^[0-9]{1,32}$/;
const enc = new TextEncoder();

const env = (k: string, dflt = "") => (Deno.env.get(k) ?? dflt).trim();
const q = (v: string) => encodeURIComponent(v);
const hex = (b: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (b: Uint8Array) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const dict = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const first = Object.values(dict).find((v) => typeof v === "string" && v);
    if (first) return first as string;
  } catch { /* fall through */ }
  throw new Error("no service role key");
}

const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": ORIGINS.includes(origin ?? "") ? origin! : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
});

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json" },
  });

const redirect = (query: string) =>
  new Response(null, { status: 302, headers: { Location: `${SITE}/?instagram=${query}` } });

function rawKey(): Uint8Array | null {
  const v = env("INSIGHTS_TOKEN_KEY");
  if (!v) return null;
  try {
    const k = unb64(v);
    return k.length === 32 ? k : null;
  } catch {
    return null;
  }
}

async function encryptToken(plain: string, raw: Uint8Array): Promise<{ cipher: string; keyId: string }> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", new Uint8Array(raw), { name: "AES-GCM" }, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, enc.encode(plain)));
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce, 0);
  out.set(ct, nonce.length);
  const kid = hex(await crypto.subtle.digest("SHA-256", new Uint8Array(raw))).slice(0, 8);
  return { cipher: b64(out), keyId: kid };
}

async function sb(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}) {
  const key = serviceKey();
  const headers: Record<string, string> = { apikey: key, Authorization: `Bearer ${key}` };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.prefer) headers["Prefer"] = init.prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  let data: unknown = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data: data as any };
}

async function callerFromToken(token: string): Promise<{ id: string } | null> {
  const key = serviceKey();
  const res = await fetch(`${SB_URL}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const u = await res.json();
  return u?.id ? { id: String(u.id) } : null;
}

const redirectUri = () =>
  env("META_REDIRECT_URI") || `${SB_URL}/functions/v1/instagram-unified/callback`;

function clientOrNull() {
  try {
    if (!rawKey()) return null;
    return instagramUnifiedLogin({
      appId: env("META_APP_ID"),
      appSecret: env("META_APP_SECRET"),
      configId: env("META_UNIFIED_CONFIG_ID"),
      redirectUri: redirectUri(),
    });
  } catch {
    return null;
  }
}

function routeOf(url: URL): string {
  const parts = url.pathname.replace(/\/+$/, "").split("/");
  const idx = parts.lastIndexOf("instagram-unified");
  if (idx === -1) return "/";
  return "/" + parts.slice(idx + 1).join("/");
}

async function requireUser(req: Request, origin: string | null) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return { error: json({ error: "unauthenticated" }, 401, origin) };
  const caller = await callerFromToken(token);
  if (!caller) return { error: json({ error: "unauthenticated" }, 401, origin) };
  return { caller };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  const url = new URL(req.url);
  const route = routeOf(url);

  try {
    if (route === "/callback") {
      if (req.method !== "GET") return new Response("Method Not Allowed", { status: 405 });
      const client = clientOrNull();
      const key = rawKey();
      if (!client || !key) return redirect("not_configured");
      const code = url.searchParams.get("code") ?? "";
      const state = url.searchParams.get("state") ?? "";
      if (!code || !STATE_RE.test(state)) return redirect("failed");

      // Consume single-use state atomically via DELETE returning row
      const stRes = await sb(
        `lynxr_oauth_states?state=eq.${q(state)}&provider_api=eq.${q(UNIFIED_API_FAMILY)}&select=creator_id,expires_at`,
        { method: "DELETE", prefer: "return=representation" },
      );
      const st = Array.isArray(stRes.data) ? stRes.data[0] : null;
      if (!st || new Date(st.expires_at).getTime() < Date.now()) return redirect("expired");

      const tokenResult = await client.exchangeCode(code);
      const discovery = await client.discoverAccounts(tokenResult.accessToken);
      const inspected = await client.inspectToken(tokenResult.accessToken);
      const { cipher, keyId } = await encryptToken(tokenResult.accessToken, key);
      const expiresAt = inspected.expiresAt ?? tokenResult.expiresAt ?? null;

      for (let i = 0; i < discovery.accounts.length; i++) {
        const acct = discovery.accounts[i];
        await sb("lynxr_instagram_accounts", {
          method: "POST",
          prefer: "resolution=merge-duplicates,return=minimal",
          body: {
            creator_id: st.creator_id,
            ig_account_id: acct.id,
            ig_username: acct.username.toLowerCase(),
            client_business_id: discovery.clientBusinessId,
            api_family: UNIFIED_API_FAMILY,
            granted_scopes: inspected.scopes,
            is_active: i === 0,
            connection_status: "active",
            last_error_code: null,
            token_expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
        });
        await sb("lynxr_instagram_tokens", {
          method: "POST",
          prefer: "resolution=merge-duplicates,return=minimal",
          body: {
            creator_id: st.creator_id,
            ig_account_id: acct.id,
            token_cipher: cipher,
            key_id: keyId,
            token_type: tokenResult.tokenType,
            expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
        });
      }
      return redirect("connected");
    }

    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
    const auth = await requireUser(req, origin);
    if (auth.error) return auth.error;
    const cid = auth.caller.id;

    if (route === "/start") {
      const client = clientOrNull();
      if (!client) return json({ error: "not_configured" }, 503, origin);
      const state = b64url(crypto.getRandomValues(new Uint8Array(32)));
      const now = Date.now();
      await sb(`lynxr_oauth_states?creator_id=eq.${q(cid)}&provider_api=eq.${q(UNIFIED_API_FAMILY)}`, { method: "DELETE" });
      const ins = await sb("lynxr_oauth_states", {
        method: "POST",
        prefer: "return=minimal",
        body: {
          state,
          creator_id: cid,
          platform: "instagram",
          handle: "unified",
          provider_api: UNIFIED_API_FAMILY,
          expires_at: new Date(now + 10 * 60_000).toISOString(),
        },
      });
      if (ins.status < 200 || ins.status >= 300) return json({ error: "state_unavailable" }, 503, origin);
      return json({ url: client.authorizationUrl(state) }, 200, origin);
    }

    if (route === "/accounts") {
      const res = await sb(
        `lynxr_instagram_accounts?creator_id=eq.${q(cid)}&select=ig_account_id,ig_username,client_business_id,granted_scopes,is_active,connection_status,last_error_code,token_expires_at,last_synced_at,connected_at&order=is_active.desc,connected_at.asc`,
      );
      if (res.status !== 200) return json({ error: "unavailable" }, 503, origin);
      return json({ accounts: res.data ?? [] }, 200, origin);
    }

    const body = await req.json().catch(() => ({}));
    const igAccountId = String(body?.igAccountId ?? "");
    if (!IG_ID_RE.test(igAccountId)) return json({ error: "bad_account_id" }, 400, origin);

    if (route === "/switch") {
      await sb(`lynxr_instagram_accounts?creator_id=eq.${q(cid)}`, {
        method: "PATCH",
        body: { is_active: false, updated_at: new Date().toISOString() },
      });
      const act = await sb(
        `lynxr_instagram_accounts?creator_id=eq.${q(cid)}&ig_account_id=eq.${q(igAccountId)}`,
        { method: "PATCH", prefer: "return=representation", body: { is_active: true, updated_at: new Date().toISOString() } },
      );
      if (act.status !== 200 || !Array.isArray(act.data) || act.data.length === 0) {
        return json({ error: "not_found" }, 404, origin);
      }
      return json({ activeAccountId: igAccountId }, 200, origin);
    }

    if (route === "/disconnect") {
      await sb(`lynxr_instagram_tokens?creator_id=eq.${q(cid)}&ig_account_id=eq.${q(igAccountId)}`, { method: "DELETE" });
      await sb(`lynxr_instagram_accounts?creator_id=eq.${q(cid)}&ig_account_id=eq.${q(igAccountId)}`, { method: "DELETE" });
      return json({ disconnected: true, igAccountId }, 200, origin);
    }

    return json({ error: "not_found" }, 404, origin);
  } catch (e) {
    const code = e instanceof InstagramUnifiedFailure ? e.code : "internal";
    console.error("instagram-unified:", route, code);
    if (route === "/callback") return redirect("failed");
    return json({ error: code }, 502, origin);
  }
});
