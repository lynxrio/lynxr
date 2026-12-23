// Tests for the insights-connect Edge Function, run WITHOUT Deno, Supabase, Instagram or TikTok: Node strips the TypeScript types,
// `Deno` and `fetch` are stubbed, and nothing touches the network. Same harness as test_edge_billing.mjs.
//
//   node --experimental-strip-types supabase/functions/test_edge_insights.mjs
//
// This function holds the keys to a creator's own platform account, so every case here is a way it could fail silently: a forged state,
// a replayed state, a token stored in the clear, a key rotation that wipes every connection, a deauthorize callback anyone could forge.
// EVERY uuid, handle, id and token in this file is invented: it is checked into a public repo.
import { createHmac, createCipheriv, randomBytes } from "node:crypto";

const DIR = new URL(".", import.meta.url).pathname;
const KEY_BYTES = Buffer.from("0123456789abcdef0123456789abcdef");           // 32 invented bytes
const ENV = {
  SUPABASE_URL: "https://sb.test",
  // the new name only: proves the fallback works on a project where the deprecated SUPABASE_SERVICE_ROLE_KEY is gone
  SUPABASE_SECRET_KEYS: JSON.stringify({ "sb_secret_x": "service-role-key" }),
  IG_APP_ID: "123456789010000",
  IG_APP_SECRET: "ig-app-secret-test",
  INSIGHTS_TOKEN_KEY: KEY_BYTES.toString("base64"),
  // TT_SCOPES deliberately unset
};
const UID = "11111111-2222-3333-4444-555555555555";
const HANDLE = "example.creator";
const LONG_TOKEN = "LONGLIVED_TOKEN_PLAINTEXT_0001";
const SHORT_TOKEN = "SHORTLIVED_TOKEN_PLAINTEXT_0001";

let handler = null;
globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };

// ── an in-memory stand-in for the three tables the function touches ──────────────────────────────
let calls = [];
let ops = [{ key: "insights.platforms", value: { instagram: true, tiktok: false } }];
let profiles = [{ creator_id: UID, platform: "instagram", handle: HANDLE, verified: true },
                { creator_id: UID, platform: "instagram", handle: "unverified.one", verified: false },
                { creator_id: UID, platform: "tiktok", handle: HANDLE, verified: true }];
let states = [];
let tokens = [];
let rpc = [];
let igShort = () => ({ status: 200, body: { data: [{ access_token: SHORT_TOKEN, user_id: "17841400000000001",
  permissions: "instagram_business_basic,instagram_business_manage_insights" }] } });
let igLong = () => ({ status: 200, body: { access_token: LONG_TOKEN, token_type: "bearer", expires_in: 5184000 } });
let igMe = () => ({ status: 200, body: { username: HANDLE, id: "17841400000000001" } });
let igRefresh = () => ({ status: 200, body: { access_token: "REFRESHED_TOKEN_PLAINTEXT_0002", token_type: "bearer", expires_in: 5184000 } });
const TT_SCOPES = "user.info.basic,user.info.profile,video.list,user.info.stats";
const TT_GRANT = {access_token:"act.DISPLAY_FIXTURE",refresh_token:"rft.DISPLAY_FIXTURE",open_id:"display-fixture-open-id",scope:TT_SCOPES,expires_in:7200,refresh_expires_in:15552000,token_type:"Bearer"};
let ttExchange = () => ({status:200,body:TT_GRANT});
let ttRefresh = () => ({status:200,body:{...TT_GRANT,access_token:"act.DISPLAY_REFRESHED",refresh_token:"rft.DISPLAY_REFRESHED"}});
let ttMe = () => ({status:200,body:{data:{user:{open_id:TT_GRANT.open_id,username:HANDLE,follower_count:0}},error:{code:"ok"}}});
let ttList = () => ({status:200,body:{data:{videos:[],has_more:false,cursor:0},error:{code:"ok"}}});
let ttRevoke = () => ({status:200,body:{}});
// Legacy Business protocol fixture only; it establishes no official API support.
let ttLegacyRefresh=()=>({status:200,body:{code:0,data:{access_token:"SYNTHETIC_LEGACY_REFRESHED",refresh_token:"SYNTHETIC_LEGACY_REFRESH",expires_in:7200}}});
let tokenPatchHook = null, completeHook = null, revokeHook = null, authValid = true, ownerExists = true;

const param = (u, name) => decodeURIComponent((u.match(new RegExp(`[?&]${name}=eq\\.([^&]*)`)) || [])[1] ?? "");
const res = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const selected = (rows,u) => rows.filter(row=>{
  const params=new URL(u).searchParams;
  for(const [field,condition] of params){
    if(!["creator_id","platform","handle","state","claim_id","grant_revision","refresh_state","refresh_attempt","expires_at","status","provider_api"].includes(field))continue;
    if(condition.startsWith("eq.")&&String(row[field])!==condition.slice(3))return false;
    if(condition==="is.null"&&row[field]!=null)return false;
    if(condition.startsWith("gt.")&&!(Date.parse(row[field])>Date.parse(condition.slice(3))))return false;
  }
  return true;
});

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = init.method || "GET";
  calls.push({ u, method, body: init.body ? String(init.body) : null });
  if (u.includes("/auth/v1/user")) {
    const tok = (init.headers?.Authorization || "").replace("Bearer ", "");
    return tok === "good-token" && authValid ? res(200, { id: UID, email: "c@example.com" }) : res(401, {});
  }
  if (u.includes("/rest/v1/lynxr_ops")) return res(200, ops);
  if (u.includes("/rest/v1/lynxr_profiles")) {
    const hit = profiles.filter((p) => p.creator_id === param(u, "creator_id") && p.platform === param(u, "platform") &&
      p.handle === param(u, "handle") && p.verified);
    return res(200, hit.map((p) => ({ handle: p.handle })));
  }
  if (u.includes("/rest/v1/lynxr_oauth_states")) {
    if (method === "POST") { states.push({created_at:new Date().toISOString(),...JSON.parse(init.body)}); return res(201); }
    if (method === "PATCH") { const rows=selected(states,u);for(const row of rows)Object.assign(row,JSON.parse(init.body));return res(200,rows.map(row=>({...row}))); }
    if (method === "DELETE" && u.includes("state=eq.")) {
      const s = param(u, "state");
      const gone = states.filter((x) => x.state === s);
      states = states.filter((x) => x.state !== s);
      return res(200, gone);
    }
    if (method === "DELETE" && u.includes("handle=eq.")) {const rows=selected(states,u);states=states.filter(x=>!rows.includes(x));return res(200,rows);}
    if (method === "DELETE") return res(200, []);                              // the creator's expired-rows sweep
  }
  if (u.includes("/rest/v1/lynxr_platform_tokens")) {
    if (method === "POST") {                                                    // upsert, merge-duplicates
      const row = JSON.parse(init.body);
      const i = tokens.findIndex((t) => t.creator_id === row.creator_id && t.platform === row.platform && t.handle === row.handle);
      if (i >= 0) tokens[i] = { ...tokens[i], ...row }; else tokens.push(row);
      return res(201);
    }
    if (method === "PATCH") {
      if(tokenPatchHook){const override=await tokenPatchHook(u,JSON.parse(init.body));if(override)return override;}
      const patch = JSON.parse(init.body);
      const rows=selected(tokens,u);for(const t of rows)Object.assign(t,patch);
      return init.prefer==="return=representation"||init.headers?.Prefer==="return=representation"?res(200,rows.map(t=>({...t}))):res(204);
    }
    if(method==="DELETE"){const rows=selected(tokens,u);tokens=tokens.filter(x=>!rows.includes(x));return init.headers?.Prefer==="return=representation"?res(200,rows.map(t=>({...t}))):res(204);}
    if (u.includes("platform_user_id=eq.")) {
      const id = param(u, "platform_user_id");
      return res(200, tokens.filter((t) => t.platform === "instagram" && t.platform_user_id === id).map((t) => ({ creator_id: t.creator_id, handle: t.handle, grant_revision:t.grant_revision,connected_at:t.connected_at })));
    }
    return res(200, selected(tokens,u).map(t=>({...t})));
  }
  if (u.includes("/rest/v1/lynxr_posts")) return res(204);
  if (u.includes("/rest/v1/rpc/record_meta_disconnect")) {
    const b=JSON.parse(init.body); rpc.push(b);
    const old=tokens.filter(t=>t.platform==="instagram"&&t.platform_user_id===b.p_user).map(t=>({...t}));
    if(revokeHook){const override=await revokeHook(b);if(override)return override;}
    const removed=tokens.filter(t=>old.some(previous=>previous.grant_revision===t.grant_revision)&&Date.parse(t.connected_at)<Date.parse(b.p_before));
    tokens=tokens.filter(t=>!removed.includes(t));
    return res(200,removed.length);
  }
  if (u.includes("/rest/v1/rpc/revoke_insights")) {
    const b = JSON.parse(init.body);
    if(revokeHook){const override=await revokeHook(b);if(override)return override;}
    rpc.push(b);
    const conditional=u.includes("revoke_insights_revision");
    const matching=t=>t.creator_id===b.p_creator&&t.platform===b.p_platform&&t.handle===b.p_handle;
    const removed=tokens.filter(t=>matching(t)&&(!conditional||t.grant_revision===b.p_revision&&(!b.p_before||Date.parse(t.connected_at)<Date.parse(b.p_before))));
    tokens=tokens.filter(t=>!removed.includes(t));
    if(!conditional||removed.length)states=states.filter(s=>!matching(s)||conditional&&b.p_before&&Date.parse(s.created_at)>=Date.parse(b.p_before));
    return res(200,removed.length);
  }
  if(u.includes("/rest/v1/rpc/complete_display_connect")||u.includes("/rest/v1/rpc/complete_insights_connect")){
    if(completeHook){const override=await completeHook();if(override)return override;}
    const b=JSON.parse(init.body),api=b.p_api??"tiktok_display_v2",state=states.find(s=>s.state===b.p_state&&s.claim_id===b.p_claim&&s.provider_api===api&&Date.parse(s.expires_at)>Date.now());
    if(!state||!ownerExists||!profiles.some(p=>p.creator_id===state.creator_id&&p.platform===state.platform&&p.handle===state.handle&&p.verified))return res(200,false);
    const row={creator_id:state.creator_id,platform:state.platform,handle:state.handle,...b.p_fields,provider_api:api,grant_revision:crypto.randomUUID(),status:"active",connected_at:new Date().toISOString(),refresh_state:"idle",refresh_attempt:null,refresh_started_at:null,provider_snapshot:null};
    tokens=tokens.filter(t=>!(t.creator_id===row.creator_id&&t.platform===row.platform&&t.handle===row.handle));tokens.push(row);states=states.filter(s=>s!==state);return res(200,true);
  }
  if (u.startsWith("https://api.instagram.com/oauth/access_token")) { const r = await igShort(); return res(r.status, r.body); }
  if (u.startsWith("https://graph.instagram.com/access_token")) { const r = await igLong(); return res(r.status, r.body); }
  if (u.startsWith("https://graph.instagram.com/v25.0/me")) { const r = await igMe(); return res(r.status, r.body); }
  if (u.startsWith("https://graph.instagram.com/refresh_access_token")) { const r = await igRefresh(); return res(r.status, r.body); }
  if(u.startsWith("https://open.tiktokapis.com/v2/oauth/token/")){const b=new URLSearchParams(init.body);const r=await (b.get("grant_type")==="refresh_token"?ttRefresh():ttExchange());return res(r.status,r.body);}
  if(u.startsWith("https://open.tiktokapis.com/v2/user/info/")){const r=await ttMe();return res(r.status,r.body);}
  if(u.startsWith("https://open.tiktokapis.com/v2/video/list/")){const r=await ttList();return res(r.status,r.body);}
  if(u.startsWith("https://open.tiktokapis.com/v2/oauth/revoke/")){const r=await ttRevoke();return res(r.status,r.body);}
  if(ENV.TT_REFRESH_URL&&u===ENV.TT_REFRESH_URL){const r=await ttLegacyRefresh();return res(r.status,r.body);}
  throw new Error("unexpected fetch " + u.split("?")[0]);
};

// Everything the function logs, so a leak shows up as a failed case rather than in production.
const logged = [];
for (const k of ["log", "warn", "error"]) console[k] = (...a) => logged.push(a.map(String).join(" "));

const results = [];
const check = (name, cond, extra = "") => results.push(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? " — " + extra : ""}`);

await import(`${DIR}/insights-connect/index.ts`);
const fn = handler;

const BASE = "https://fn.test/functions/v1/insights-connect";
const post = (path, body, token = "good-token") =>
  fn(new Request(BASE + path, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, origin: "https://lynxr.io", "content-type": "application/json" },
    body: JSON.stringify(body),
  }));
const get = (path) => fn(new Request(BASE + path, { method: "GET" }));
const reset = () => { calls = []; states = []; tokens = []; rpc = []; logged.length = 0; tokenPatchHook=null;completeHook=null;revokeHook=null;authValid=true;ownerExists=true; };
const startIg = async () => {
  const r = await post("", { action: "start", platform: "instagram", handle: HANDLE });
  const j = await r.json();
  return { r, url: j.url, state: j.url ? new URL(j.url).searchParams.get("state") : null };
};
const loc = (r) => r.headers.get("location");

// ── 13. the preflight ────────────────────────────────────────────────────────────────────────────
let r = await fn(new Request(BASE, { method: "OPTIONS", headers: { origin: "https://lynxr.io" } }));
{
  const allowed = (r.headers.get("access-control-allow-headers") ?? "").toLowerCase().split(/\s*,\s*/);
  check("preflight 204, and it allows every header a browser caller sends (apikey included)",
    r.status === 204 && ["authorization", "apikey", "content-type", "x-client-info"].every((h) => allowed.includes(h)));
}
r = await fn(new Request("https://fn.test/", { method: "OPTIONS", headers: { origin: "https://lynxr.io" } }));
check("the same preflight works when the platform strips the function name from the path", r.status === 204);

// ── 1. who may start, and whether the platform is offered ────────────────────────────────────────
reset();
r = await post("", { action: "start", platform: "instagram", handle: HANDLE }, "bad-token");
check("1. a bad bearer -> 401", r.status === 401);
r = await fn(new Request(BASE, { method: "POST", body: "{}" }));
check("1. no bearer at all -> 401", r.status === 401);
ops = [{ key: "insights.platforms", value: { instagram: false, tiktok: false } }];
r = await post("", { action: "start", platform: "instagram", handle: HANDLE });
check("1. a good bearer but the platform switched off -> 409 not_offered", r.status === 409 && (await r.json()).error === "not_offered");
ops = [];
r = await post("", { action: "start", platform: "instagram", handle: HANDLE });
check("1. no 'insights.platforms' row at all counts as off", r.status === 409 && (await r.json()).error === "not_offered");
ops = [{ key: "insights.platforms", value: { instagram: true, tiktok: false } }];
r = await post("", { action: "start", platform: "facebook", handle: HANDLE });
check("platform is an allow-list: anything else -> 400", r.status === 400);
r = await post("", { action: "start", platform: "instagram", handle: "Bad Handle; drop" });
check("a handle that is not a handle -> 400 before any query", r.status === 400);

// ── 2. an unverified profile can never be connected ──────────────────────────────────────────────
reset();
r = await post("", { action: "start", platform: "instagram", handle: "unverified.one" });
check("2. a profile the caller has not verified -> 409 not_verified", r.status === 409 && (await r.json()).error === "not_verified");
r = await post("", { action: "start", platform: "instagram", handle: "someone.else" });
check("2. a profile the caller does not have at all -> 409 not_verified", r.status === 409 && (await r.json()).error === "not_verified");
check("2. ... and no state row was written for either", states.length === 0);

// ── 3. TikTok is refused while TT_SCOPES is unset ────────────────────────────────────────────────
reset();
ops = [{ key: "insights.platforms", value: { instagram: true, tiktok: true } }];
r = await post("", { action: "start", platform: "tiktok", handle: HANDLE });
check("3. TikTok with TT_SCOPES unset -> 409 not_configured", r.status === 409 && (await r.json()).error === "not_configured");
check("3. ... and nothing was sent to tiktok.com, and no state was written",
  !calls.some((c) => c.u.includes("tiktok.com")) && states.length === 0);
ENV.TT_CLIENT_KEY = "tt-key-test"; ENV.TT_CLIENT_SECRET = "tt-secret-test";
r = await post("", { action: "start", platform: "tiktok", handle: HANDLE });
check("3. a key and secret without scopes is still refused", r.status === 409 && (await r.json()).error === "not_configured");
// a callback must refuse too, or a state minted before the scope list was removed could still exchange a code
states.push({ state: "t".repeat(43), creator_id: UID, platform: "tiktok", handle: HANDLE, expires_at: new Date(Date.now() + 60000).toISOString() });
calls.length = 0;
r = await get("/tt?code=abc&state=" + "t".repeat(43));
check("3. the TikTok callback exchanges nothing while TT_SCOPES is unset",
  loc(r) === "https://lynxr.io/?insights=failed" && !calls.some((c) => c.u.includes("tiktok.com") || c.u.includes("business-api")));
delete ENV.TT_CLIENT_KEY; delete ENV.TT_CLIENT_SECRET;
ops = [{ key: "insights.platforms", value: { instagram: true, tiktok: false } }];

// ── the authorize URL itself ─────────────────────────────────────────────────────────────────────
reset();
{
  const { r: rr, url, state } = await startIg();
  const p = new URL(url).searchParams;
  check("start: the Instagram authorize URL carries the app id, the exact redirect URI, both scopes and a state",
    rr.status === 200 && url.startsWith("https://www.instagram.com/oauth/authorize?") && p.get("client_id") === ENV.IG_APP_ID &&
    p.get("redirect_uri") === "https://sb.test/functions/v1/insights-connect/ig" && p.get("response_type") === "code" &&
    p.get("scope") === "instagram_business_basic,instagram_business_manage_insights" && state.length >= 32);
  check("start: the state row is stored with a ten-minute expiry and the caller's id",
    states.length === 1 && states[0].creator_id === UID && states[0].handle === HANDLE &&
    Math.abs(Date.parse(states[0].expires_at) - Date.now() - 600000) < 5000);
  check("start: the response carries the CORS headers for the page's origin", rr.headers.get("access-control-allow-origin") === "https://lynxr.io");
}

// ── 4. an unknown state ──────────────────────────────────────────────────────────────────────────
reset();
r = await get("/ig?code=abc&state=" + "z".repeat(43));
check("4. GET /ig with an unknown state -> 302 to /?insights=failed", r.status === 302 && loc(r) === "https://lynxr.io/?insights=failed");
check("4. ... and api.instagram.com was never called", !calls.some((c) => c.u.includes("api.instagram.com")));
calls.length = 0;
r = await get("/ig?code=abc&state=short");
check("4. a malformed state is refused without even a database read", loc(r) === "https://lynxr.io/?insights=failed" &&
  !calls.some((c) => c.u.includes("lynxr_oauth_states")));
r = await get("/ig?error=access_denied&state=" + "z".repeat(43));
check("the documented cancel case -> /?insights=cancelled", loc(r) === "https://lynxr.io/?insights=cancelled");

// ── 5. single use ────────────────────────────────────────────────────────────────────────────────
reset();
{
  const { state } = await startIg();
  const first = await get(`/ig?code=thecode%23_&state=${state}`);
  const second = await get(`/ig?code=thecode&state=${state}`);
  check("5. the first use of a state connects", loc(first) === "https://lynxr.io/?insights=connected&platform=instagram");
  check("5. the SECOND use of the same state is a 302 failure (single-use)", loc(second) === "https://lynxr.io/?insights=failed");
  const ex = calls.filter((c) => c.u.startsWith("https://api.instagram.com/oauth/access_token"));
  check("5. ... and the second never reached Instagram's code exchange", ex.length === 1);
  const form = new URLSearchParams(ex[0].body);
  check("the code exchange sends the code WITHOUT Meta's trailing #_, and the identical redirect_uri",
    form.get("code") === "thecode" && form.get("redirect_uri") === "https://sb.test/functions/v1/insights-connect/ig" &&
    form.get("grant_type") === "authorization_code");
}
reset();
{
  const { state } = await startIg();
  states[0].expires_at = new Date(Date.now() - 1000).toISOString();
  r = await get(`/ig?code=c&state=${state}`);
  check("an EXPIRED state fails even though it exists", loc(r) === "https://lynxr.io/?insights=failed" &&
    !calls.some((c) => c.u.includes("api.instagram.com")));
}

// ── 6. a creator who unticked the insights permission ────────────────────────────────────────────
reset();
{
  const { state } = await startIg();
  igShort = () => ({ status: 200, body: { data: [{ access_token: SHORT_TOKEN, user_id: "17841400000000001", permissions: "instagram_business_basic" }] } });
  r = await get(`/ig?code=c&state=${state}`);
  check("6. permissions without manage_insights -> 302 no_scope and NO token row", loc(r) === "https://lynxr.io/?insights=no_scope" && tokens.length === 0);
  igShort = () => ({ status: 200, body: { data: [{ access_token: SHORT_TOKEN, user_id: "17841400000000001",
    permissions: "instagram_business_basic,instagram_business_manage_insights" }] } });
}

// ── a token for some OTHER account ───────────────────────────────────────────────────────────────
reset();
{
  const { state } = await startIg();
  igMe = () => ({ status: 200, body: { username: "somebody.else" } });
  r = await get(`/ig?code=c&state=${state}`);
  check("a connect that lands on a DIFFERENT instagram account than the verified one stores nothing", loc(r) === "https://lynxr.io/?insights=failed" && tokens.length === 0);
  igMe = () => ({ status: 200, body: { username: HANDLE, id: "17841400000000001" } });
}

// Unknown identity is never permission to store a grant. All provider calls remain stubbed.
for (const response of [
  () => ({ status: 200, body: {} }),
  () => ({ status: 200, body: { username: 123 } }),
  () => ({ status: 200, body: { username: "bad handle" } }),
  () => ({ status: 503, body: { error: { message: "synthetic unavailable" } } }),
  () => { throw Error("synthetic network failure"); },
]) {
  reset(); const { state } = await startIg(); igMe = response;
  r = await get(`/ig?code=c&state=${state}`);
  check("unknown Instagram identity fails closed without persisting a grant", loc(r) === "https://lynxr.io/?insights=failed" && tokens.length === 0 && states.length === 0);
  calls.length = 0; r = await get(`/ig?code=c&state=${state}`);
  check("unknown-identity callback cannot replay its consumed OAuth state", loc(r) === "https://lynxr.io/?insights=failed" && !calls.some(c=>c.u.includes("api.instagram.com")));
}
igMe = () => ({ status: 200, body: { username: HANDLE, id: "17841400000000001" } });

// ── 7 + 8. the happy path, and the round trip through /token ─────────────────────────────────────
reset();
let seeded;
{
  const { state } = await startIg();
  r = await get(`/ig/?code=c&state=${state}`);                // note the trailing slash: both forms route
  check("7. happy path -> 302 connected", loc(r) === "https://lynxr.io/?insights=connected&platform=instagram");
  const up = calls.find((c) => c.u.includes("rpc/complete_insights_connect") && c.method === "POST");
  const row = tokens[0];
  seeded = row;
  check("7. completion atomically consumes the owner/API-bound claim", JSON.parse(up.body).p_api === "instagram_graph_v25" && !!JSON.parse(up.body).p_claim && states.length === 0);
  check("7. token_cipher is NOT the plaintext token, and a key_id rides with it",
    row.token_cipher && row.token_cipher !== LONG_TOKEN && !row.token_cipher.includes(LONG_TOKEN) && /^instagram-v25:[0-9a-f]{8}$/.test(row.key_id));
  check("7. the row carries the user id, scopes, an expiry about 60 days out and status active",
    row.platform_user_id === "17841400000000001" && row.scopes.includes("instagram_business_manage_insights") &&
    row.status === "active" && Math.abs(Date.parse(row.expires_at) - Date.now() - 5184000_000) < 5000 && row.refresh_cipher === null);
  const dbCalls = calls.filter((c) => c.u.startsWith("https://sb.test"));
  check("7. neither plaintext token ever went to the database", !dbCalls.some((c) => (c.body ?? "").includes(LONG_TOKEN) || (c.body ?? "").includes(SHORT_TOKEN)));
  check("7. the SHORT-lived token is never stored at all (only the long-lived one is exchanged and kept)",
    !tokens.some((t) => JSON.stringify(t).includes(SHORT_TOKEN)));
  const out = logged.join("\n");
  check("7. nothing logged contains a token, the secret, the key, or the creator's full uuid or handle",
    ![LONG_TOKEN, SHORT_TOKEN, ENV.IG_APP_SECRET, ENV.INSIGHTS_TOKEN_KEY, UID, HANDLE, row.token_cipher].some((s) => out.includes(s)), out.slice(0, 200));
  check("7. lane reset is part of the same completion RPC, not a separate racy request",
    !!up && !calls.some((c) => c.u.includes("/rest/v1/lynxr_posts") && c.method === "PATCH"));
  // independent check of the stored format with Node's own crypto: 12-byte nonce, then ciphertext, then a 16-byte tag
  const raw = Buffer.from(row.token_cipher, "base64");
  const d = (await import("node:crypto")).createDecipheriv("aes-256-gcm", KEY_BYTES, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(raw.length - 16));
  const plain = Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString();
  check("8. the stored cipher is AES-256-GCM with the nonce prepended (decrypted independently with node:crypto)", plain === LONG_TOKEN);
}

const tokenPost = (body, bearer = "service-role-key") =>
  fn(new Request(BASE + "/token", {
    method: "POST", headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body: JSON.stringify(body),
  }));
const ids = { creator_id: UID, platform: "instagram", handle: HANDLE, provider_api:"instagram_graph_v25" };

r = await tokenPost(ids);
{
  const j = await r.json();
  check("8. round trip: /token returns the original plaintext token, the user id and the expiry",
    r.status === 200 && j.access_token === LONG_TOKEN && j.platform_user_id === "17841400000000001" && !!j.expires_at);
  check("8. ... and /token carries no CORS header even on success", !r.headers.get("access-control-allow-origin"));
}

// ── 9. /token is invisible to anyone without the service key ─────────────────────────────────────
r = await tokenPost(ids, "not-the-service-key");
check("9. /token with a wrong bearer -> 404 and no CORS header", r.status === 404 && ![...r.headers.keys()].some((h) => h.startsWith("access-control-")));
r = await fn(new Request(BASE + "/token", { method: "POST", body: JSON.stringify(ids) }));
check("9. /token with no bearer at all -> 404", r.status === 404);
r = await fn(new Request(BASE + "/token", { method: "POST", headers: { authorization: "Bearer good-token" }, body: JSON.stringify(ids) }));
check("9. a creator's own access token is not the service key -> 404", r.status === 404);
r = await tokenPost(ids, "service-role-key");
check("9. the service key given in the platform's new-style dictionary is accepted", r.status === 200);
r = await fn(new Request(BASE + "/token", { method: "OPTIONS", headers: { origin: "https://lynxr.io" } }));
check("9. an OPTIONS preflight on /token is a 404 with no CORS, so a browser cannot even probe it", r.status === 404 && !r.headers.get("access-control-allow-origin"));
r = await tokenPost({ creator_id: "not-a-uuid", platform: "instagram", handle: HANDLE });
check("/token validates its body before any query", r.status === 400);
r = await tokenPost({ ...ids, handle: "never.connected" });
check("/token with no row -> 404 no_token", r.status === 404 && (await r.json()).error === "no_token");

// ── 10. a rotated key must not delete anything ───────────────────────────────────────────────────
tokens = [{ ...seeded, key_id: "deadbeef" }];
logged.length = 0;
r = await tokenPost(ids);
check("10. a stored key_id that differs -> 409 key_rotated", r.status === 409 && (await r.json()).error === "key_rotated");
check("10. ... the row is STILL THERE afterwards, and nothing was revoked", tokens.length === 1 && rpc.length === 0);
check("10. ... and it logged exactly one console.error line", logged.filter((l) => l.includes("key_id mismatch")).length === 1);

// ── 11. a dead token is deleted by the one function that deletes ─────────────────────────────────
const soon = () => ({ ...seeded, connected_at: new Date(Date.now() - 50 * 86400_000).toISOString(),
  expires_at: new Date(Date.now() + 2 * 86400_000).toISOString() });
tokens = [soon()]; rpc = []; calls.length = 0;
igRefresh = () => ({ status: 400, body: { error: { type: "OAuthException", code: 190, message: "Error validating access token" } } });
r = await tokenPost(ids);
check("11. a definitive dead token is conditionally removed by revision, and needs_reconnect is returned",
  r.status === 409 && (await r.json()).error === "needs_reconnect" && rpc.length === 1 && rpc[0].p_revision === seeded.grant_revision);
check("11. ... the token row is gone", tokens.length === 0);

tokens = [soon()]; rpc = [];
igRefresh = () => ({ status: 400, body: { error: { type: "OAuthException", code: 4, message: "rate limit" } } });
r = await tokenPost(ids);
check("a RATE LIMIT (an OAuthException, code 4) is transient: 503, nothing revoked, row kept",
  r.status === 503 && (await r.json()).error === "transient" && rpc.length === 0 && tokens.length === 1);
igRefresh = () => ({ status: 503, body: {} });
r = await tokenPost(ids);
check("an unconfirmed HTTP 5xx refresh cannot be repeated automatically", r.status === 409 && rpc.length === 0 && tokens[0].refresh_state === "uncertain" && tokens[0].status === "needs_reconnect");
tokens = [soon()];

igRefresh = () => ({ status: 200, body: { access_token: "REFRESHED_TOKEN_PLAINTEXT_0002", token_type: "bearer", expires_in: 5184000 } });
r = await tokenPost(ids);
{
  const j = await r.json();
  check("a token inside the refresh window is refreshed first, and the NEW token is returned", r.status === 200 && j.access_token === "REFRESHED_TOKEN_PLAINTEXT_0002");
  check("... the row is re-encrypted with a later expiry and a refreshed_at, never the plaintext",
    tokens[0].token_cipher !== seeded.token_cipher && !tokens[0].token_cipher.includes("REFRESHED") && !!tokens[0].refreshed_at &&
    Date.parse(tokens[0].expires_at) > Date.now() + 50 * 86400_000);
}
tokens = [{ ...soon(), connected_at: new Date().toISOString() }];
calls.length = 0;
r = await tokenPost(ids);
check("a token connected under 24 hours ago is not refreshed (Instagram refuses it, and that refusal looks like death)",
  r.status === 200 && !calls.some((c) => c.u.includes("refresh_access_token")));

tokens = [{ ...seeded, connected_at: new Date(Date.now() - 50 * 86400_000).toISOString(), expires_at: new Date(Date.now() + 20 * 86400_000).toISOString() }];
calls.length = 0;
r = await tokenPost(ids);
check("a token 20 days from expiry is NOT refreshed under the default 10-day window", r.status === 200 && !calls.some((c) => c.u.includes("refresh_access_token")));
calls.length = 0;
r = await tokenPost({ ...ids, refresh_before_days: 30 });
check("... but IS refreshed when the worker's own INSIGHTS_REFRESH_BEFORE_DAYS says 30", r.status === 200 && calls.some((c) => c.u.includes("refresh_access_token")));

// ── 12. Meta's deauthorize callback ──────────────────────────────────────────────────────────────
const b64url = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const signed = (payloadObj, secret = ENV.IG_APP_SECRET) => {
  const payload = b64url(JSON.stringify({algorithm:"HMAC-SHA256",issued_at:Math.floor(Date.now()/1000),...payloadObj}));
  const sig = b64url(createHmac("sha256", secret).update(payload).digest());
  return `${sig}.${payload}`;                                      // Meta sends <signature>.<payload>
};
const deauth = (signedRequest) =>
  fn(new Request(BASE + "/ig-deauth", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ signed_request: signedRequest }),
  }));
tokens = [{ ...seeded }]; rpc = []; logged.length = 0;
r = await deauth(signed({ user_id: "17841400000000001" }, "the-wrong-secret"));
check("12. a bad HMAC -> 200 with an empty body (never a 4xx that confirms the format)", r.status === 200 && (await r.text()) === "");
check("12. ... and revoke_insights was NOT called, and the row survives", rpc.length === 0 && tokens.length === 1);
check("12. ... with one console.warn", logged.filter((l) => l.includes("signature did not verify")).length === 1);
r = await deauth("garbage");
check("12. a body that is not even shaped like a signed request -> 200, nothing revoked", r.status === 200 && rpc.length === 0);
r = await deauth(signed({ user_id: "17841400000000001" }));
check("12. a valid signed event invokes atomic subject withdrawal for the matching identity", r.status === 200 && rpc.length === 1 &&
  rpc[0].p_user === seeded.platform_user_id && /^[0-9a-f]{64}$/.test(rpc[0].p_subject) && tokens.length === 0);
check("12. ... the deauth route carries no CORS header", !r.headers.get("access-control-allow-origin"));
tokens = [{ ...seeded }]; rpc = [];
r = await deauth(signed({ user_id: "99999999999" }));
check("12. an unknown subject records withdrawal without deleting an unrelated grant", r.status === 200 && rpc.length === 1 && tokens.length === 1);

// ── Official Display HTTP orchestration. All responses and metrics are fixtures. ────────────────
ENV.TT_CLIENT_KEY="display-client-fixture";ENV.TT_CLIENT_SECRET="display-secret-fixture";
ENV.TT_SCOPES=TT_SCOPES;ops[0].value.tiktok=true;
reset();
r=await post("",{action:"start",platform:"tiktok",handle:HANDLE});
check("Display requires explicit API mode, not merely populated credentials",r.status===409&&states.length===0);
ENV.TT_API_MODE="display_v2";
const startTt=async()=>{const r=await post("",{action:"start",platform:"tiktok",handle:HANDLE,creator_id:"foreign-owner-ignored"});const j=await r.json();return {r,url:j.url,state:j.url?new URL(j.url).searchParams.get("state"):null};};
const ttIds={creator_id:UID,platform:"tiktok",handle:HANDLE,provider_api:"tiktok_display_v2"};
const goodTtMe=ttMe,goodTtList=ttList,goodTtRefresh=ttRefresh,goodTtRevoke=ttRevoke;
{
 reset();const first=await startTt();const second=await startTt();
 check("Display start cancels older in-flight states and binds actual Auth owner/API family",first.r.status===200&&second.r.status===200&&states.length===1&&states[0].creator_id===UID&&states[0].provider_api==="tiktok_display_v2");
 r=await get(`/tt?code=fixture&state=${first.state}`);
 check("cancelled older Display callback performs no exchange",loc(r)==="https://lynxr.io/?insights=failed"&&!calls.some(c=>c.u.includes("/v2/oauth/token/")));
}
let ttSeed;
{
 reset();const {state,url}=await startTt();const parsed=new URL(url);
 check("Display authorize URL uses official host/scopes and never client secret",parsed.hostname==="www.tiktok.com"&&parsed.searchParams.get("scope")===TT_SCOPES&&!url.includes(ENV.TT_CLIENT_SECRET));
 r=await get(`/tt?code=fixture&state=${state}`);
 check("Display callback exchanges, verifies identity and atomically completes the state-bound grant",loc(r)==="https://lynxr.io/?insights=connected&platform=tiktok"&&tokens.length===1&&states.length===0);
 ttSeed={...tokens[0]};
 check("Display grant stores encrypted access/refresh, actual expiries and rollback-safe API namespace",ttSeed?.provider_api==="tiktok_display_v2"&&ttSeed.key_id.startsWith("display-v2:")&&!JSON.stringify(ttSeed).includes(TT_GRANT.access_token)&&!JSON.stringify(ttSeed).includes(TT_GRANT.refresh_token)&&!!ttSeed.grant_revision&&!!ttSeed.refresh_expires_at);
 const before=calls.filter(c=>c.u.includes("/v2/oauth/token/")).length;r=await get(`/tt?code=fixture&state=${state}`);
 check("Display callback replay cannot exchange again",loc(r)==="https://lynxr.io/?insights=failed"&&calls.filter(c=>c.u.includes("/v2/oauth/token/")).length===before);
 r=await tokenPost({...ttIds,provider_api:undefined});
 check("legacy watch-time worker never receives a Display token",r.status===409&&(await r.json()).error==="unsupported_provider");
 r=await tokenPost(ttIds);const value=await r.json();
 check("explicit Display service caller receives correct family/revision without a refresh far from expiry",r.status===200&&value.provider_api==="tiktok_display_v2"&&value.access_token===TT_GRANT.access_token&&value.grant_revision===ttSeed.grant_revision);
}
for(const body of [{data:{user:{open_id:TT_GRANT.open_id,username:"another.creator"}},error:{code:"ok"}},{data:{user:{open_id:"another-open-id",username:HANDLE}},error:{code:"ok"}},{data:{},error:{code:"ok"}}]){
 reset();const {state}=await startTt();ttMe=()=>({status:200,body});
 r=await get(`/tt?code=fixture&state=${state}`);
 check("Display unknown/mismatched identity persists nothing and cannot revoke a different authorization",loc(r)==="https://lynxr.io/?insights=failed"&&tokens.length===0&&!calls.some(c=>c.u.includes("/v2/oauth/revoke/")));
}
ttMe=goodTtMe;
{
 reset();const {state}=await startTt();completeHook=()=>{states=[];return null;};
 r=await get(`/tt?code=fixture&state=${state}`);
 check("disconnect/cancellation during external OAuth work wins at atomic completion",loc(r)==="https://lynxr.io/?insights=failed"&&tokens.length===0);
}
{
 reset();const {state}=await startTt();const newer=crypto.randomUUID();
 completeHook=()=>{states=[];tokens=[{...ttSeed,grant_revision:newer}];return res(200,false);};
 r=await get(`/tt?code=fixture&state=${state}`);
 check("an older refused callback cannot remotely revoke or overwrite a replacement grant",loc(r)==="https://lynxr.io/?insights=failed"&&tokens[0].grant_revision===newer&&!calls.some(c=>c.u.includes("/v2/oauth/revoke/")));
}
{
 reset();const {state}=await startTt();
 completeHook=()=>{states=[];tokens=[{...ttSeed}];return res(503,{});};
 r=await get(`/tt?code=fixture&state=${state}`);
 check("an unconfirmed commit response cannot revoke a possibly committed authorization or claim success",loc(r)==="https://lynxr.io/?insights=failed"&&tokens[0].grant_revision===ttSeed.grant_revision&&!calls.some(c=>c.u.includes("/v2/oauth/revoke/")));
}
const seedTt=()=>{reset();tokens=[{...ttSeed}];ttMe=goodTtMe;ttList=goodTtList;ttRefresh=goodTtRefresh;ttRevoke=goodTtRevoke;};
{
 seedTt();tokens[0].expires_at=new Date(Date.now()+60000).toISOString();
 let release,entered;const barrier=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 ttRefresh=async()=>{entered();await barrier;return goodTtRefresh();};
 const first=tokenPost(ttIds);await started;const second=await tokenPost(ttIds);release();const one=await first;
 check("concurrent Display refresh sends only one rotating provider request",one.status===200&&second.status===503&&calls.filter(c=>c.u.includes("/v2/oauth/token/")&&c.body.includes("grant_type=refresh_token")).length===1);
 const value=await one.json();check("rotated access/refresh persist under a new grant revision",value.access_token==="act.DISPLAY_REFRESHED"&&tokens[0].grant_revision!==ttSeed.grant_revision&&tokens[0].refresh_state==="idle"&&!JSON.stringify(tokens[0]).includes("rft.DISPLAY_REFRESHED"));
}
{
 seedTt();tokens[0].expires_at=new Date(Date.now()+60000).toISOString();ttRefresh=()=>{throw Error("private provider request text "+ENV.TT_CLIENT_SECRET);};
 r=await tokenPost(ttIds);const count=calls.filter(c=>c.u.includes("/v2/oauth/token/")).length;
 const retry=await tokenPost(ttIds);
 check("lost rotating refresh remains uncertain and cannot automatically rotate a second time",r.status===409&&retry.status===409&&tokens[0].refresh_state==="uncertain"&&tokens[0].status==="needs_reconnect"&&calls.filter(c=>c.u.includes("/v2/oauth/token/")).length===count);
}
{
 seedTt();tokens[0].expires_at=new Date(Date.now()+60000).toISOString();
 tokenPatchHook=(_url,patch)=>patch.token_cipher?res(503,{}):null;
 r=await tokenPost(ttIds);
 check("unconfirmed rotated-token persistence never returns the new token or retries old rotation",r.status===503&&tokens[0].status==="needs_reconnect"&&tokens[0].refresh_state==="uncertain"&&!(await r.text()).includes("DISPLAY_REFRESHED"));
}
{
 seedTt();tokens[0].expires_at=new Date(Date.now()+60000).toISOString();const newer=crypto.randomUUID();
 tokenPatchHook=(_url,patch)=>{if(patch.token_cipher){tokens=[{...ttSeed,grant_revision:newer}];tokenPatchHook=null;}return null;};
 r=await tokenPost(ttIds);
 check("a reconnect during refresh cannot be overwritten or revoked by the older result",r.status===503&&tokens[0].grant_revision===newer&&tokens[0].status==="active");
}
{
 seedTt();r=await post("",{action:"sync",platform:"tiktok",handle:HANDLE});
 check("owner-initiated Display sync stores real normalized fixture counts with explicit coverage",r.status===200&&tokens[0].provider_snapshot?.account.followers===0&&tokens[0].provider_snapshot?.account.likes===null&&tokens[0].provider_snapshot?.coverage.scope==="authorized_account_public_videos");
 const before=calls.filter(c=>c.u.includes("/v2/video/list/")).length;r=await post("",{action:"sync",platform:"tiktok",handle:HANDLE});
 check("cached Display refresh keeps its observation time and avoids another provider call",r.status===200&&(await r.json()).cached===true&&calls.filter(c=>c.u.includes("/v2/video/list/")).length===before);
}
{
 seedTt();ttList=()=>{tokens=[];return goodTtList();};r=await post("",{action:"sync",platform:"tiktok",handle:HANDLE});
 check("disconnect during Display synchronization cannot recreate private evidence",r.status===409&&tokens.length===0);
}
{
 seedTt();const newer=crypto.randomUUID();ttList=()=>{tokens=[{...ttSeed,grant_revision:newer}];return goodTtList();};r=await post("",{action:"sync",platform:"tiktok",handle:HANDLE});
 check("old Display sync cannot attach a snapshot to a replacement grant",r.status===409&&tokens[0].grant_revision===newer&&tokens[0].provider_snapshot===null);
}
{
 seedTt();ttList=()=>{authValid=false;return goodTtList();};r=await post("",{action:"sync",platform:"tiktok",handle:HANDLE});
 check("Auth revocation during Display sync refuses persistence",r.status===401&&tokens[0].provider_snapshot===null);
}
{
 seedTt();ttRevoke=()=>({status:503,body:{error:"server_error"}});r=await post("",{action:"disconnect",platform:"tiktok",handle:HANDLE});const value=await r.json();
 check("remote revoke failure still deletes local grant and explicitly reports remote uncertainty",r.status===200&&tokens.length===0&&value.localRemoved===true&&value.remoteRevocation==="unconfirmed");
 seedTt();r=await post("",{action:"disconnect",platform:"tiktok",handle:HANDLE});
 check("confirmed remote revoke is distinct from merely deleting local data",r.status===200&&(await r.json()).remoteRevocation==="confirmed"&&tokens.length===0);
}
check("Display logs contain no token, refresh token, secret, cipher or full owner identifier",![TT_GRANT.access_token,TT_GRANT.refresh_token,ENV.TT_CLIENT_SECRET,UID,ttSeed.token_cipher].some(s=>logged.join("\n").includes(s)));

// Instagram real-transport orchestration boundaries, still synthetic/no network.
const goodIgMe=()=>({status:200,body:{username:HANDLE,id:"17841400000000001"}});
const goodIgRefresh=()=>({status:200,body:{access_token:"REFRESHED_TOKEN_PLAINTEXT_0002",token_type:"bearer",expires_in:5184000}});
const seedIg=()=>{reset();tokens=[soon()];igMe=goodIgMe;igRefresh=goodIgRefresh;};
{
 reset();igMe=goodIgMe;const first=await startIg(),second=await startIg();
 r=await get(`/ig?code=fixture&state=${first.state}`);
 check("a superseded Instagram state cannot start an exchange",first.r.status===200&&second.r.status===200&&loc(r)==="https://lynxr.io/?insights=failed"&&!calls.some(c=>c.u.includes("api.instagram.com")));
}
{
 reset();igMe=goodIgMe;const {state}=await startIg();completeHook=()=>{states=[];return null;};
 r=await get(`/ig?code=fixture&state=${state}`);
 check("Instagram disconnect during external exchange prevents late atomic completion",loc(r)==="https://lynxr.io/?insights=failed"&&tokens.length===0);
}
{
 reset();igMe=goodIgMe;const {state}=await startIg();completeHook=()=>{ownerExists=false;states=[];return null;};
 r=await get(`/ig?code=fixture&state=${state}`);
 check("a deleted Auth account cannot finish an Instagram connection",loc(r)==="https://lynxr.io/?insights=failed"&&tokens.length===0);
}
{
 reset();igMe=goodIgMe;const {state}=await startIg(),newer=crypto.randomUUID();
 completeHook=()=>{states=[];tokens=[{...seeded,grant_revision:newer}];return res(200,false);};
 r=await get(`/ig?code=fixture&state=${state}`);
 check("refused old Instagram callback cannot overwrite or revoke a replacement grant",loc(r)==="https://lynxr.io/?insights=failed"&&tokens[0].grant_revision===newer&&rpc.length===0);
}
{
 seedIg();let entered,release;const started=new Promise(r=>entered=r),barrier=new Promise(r=>release=r);
 igRefresh=async()=>{entered();await barrier;return goodIgRefresh();};
 const first=tokenPost(ids);await started;const second=await tokenPost(ids);release();const one=await first;
 check("concurrent Instagram refresh sends only one provider request",one.status===200&&second.status===503&&calls.filter(c=>c.u.includes("refresh_access_token")).length===1);
 check("Instagram refresh advances the grant revision only after encrypted persistence",tokens[0].grant_revision!==seeded.grant_revision&&tokens[0].refresh_state==="idle");
}
{
 seedIg();tokenPatchHook=(_url,patch)=>{if(patch.token_cipher){tokens=[];states=[];tokenPatchHook=null;}return null;};
 r=await tokenPost(ids);
 check("disconnect while Instagram refresh runs cannot resurrect or return the discarded grant",r.status===503&&tokens.length===0&&!(await r.text()).includes("REFRESHED_TOKEN"));
}
{
 seedIg();const newer=crypto.randomUUID();igRefresh=()=>{tokens=[{...seeded,grant_revision:newer}];return {status:400,body:{error:{code:190}}};};
 r=await tokenPost(ids);
 check("a definitive error for an old Instagram revision cannot delete its replacement",r.status===503&&tokens[0].grant_revision===newer&&tokens[0].status==="active");
}
{
 seedIg();tokenPatchHook=(_url,patch)=>patch.token_cipher?res(503,{}):null;
 r=await tokenPost(ids);const previous=calls.filter(c=>c.u.includes("refresh_access_token")).length,retry=await tokenPost(ids);
 check("unconfirmed Instagram refresh persistence never releases plaintext or retries the provider",r.status===503&&retry.status===409&&tokens[0].refresh_state==="uncertain"&&calls.filter(c=>c.u.includes("refresh_access_token")).length===previous&&!(await r.text()).includes("REFRESHED_TOKEN"));
}
{
 seedIg();igRefresh=()=>{throw Error(ENV.IG_APP_SECRET+' private URL');};
 r=await tokenPost(ids);const previous=calls.filter(c=>c.u.includes("refresh_access_token")).length,retry=await tokenPost(ids);
 check("lost Instagram refresh outcomes require reconnection and expose no provider diagnostic text",r.status===409&&retry.status===409&&calls.filter(c=>c.u.includes("refresh_access_token")).length===previous&&!logged.join("\n").includes(ENV.IG_APP_SECRET));
}
{
 seedIg();tokens=[{...seeded}];const old=Math.floor(Date.now()/1000)-7200;
 r=await deauth(signed({user_id:seeded.platform_user_id,issued_at:old}));
 check("a delayed signed Instagram event preserves a connection established later",r.status===200&&tokens.length===1);
 for(const patch of [{algorithm:"other"},{issued_at:undefined},{issued_at:Date.now()},{user_id:9007199254740992}]){
  r=await deauth(signed({user_id:seeded.platform_user_id,...patch}));
  check("invalid signed-event metadata never revokes a grant",r.status===200&&tokens.length===1);
 }
}
{
 seedIg();const newer=crypto.randomUUID();
 revokeHook=()=>{tokens=[{...seeded,grant_revision:newer}];revokeHook=null;return null;};
 r=await deauth(signed({user_id:seeded.platform_user_id}));
 check("reconnect between deauthorization lookup and revoke wins the conditional SQL boundary",r.status===200&&tokens[0].grant_revision===newer);
}
{
 seedIg();revokeHook=()=>res(503,{});
 r=await deauth(signed({user_id:seeded.platform_user_id}));
 check("a valid event with unconfirmed deletion returns retryable failure, never a false acknowledgement",r.status===503&&tokens.length===1);
 r=await deauth('x'.repeat(40000));
 check("oversized signed-request input is refused without touching a grant",r.status===200&&tokens.length===1);
}
check("Instagram hardened paths never log tokens, secrets, ciphers or full owner identifiers",![LONG_TOKEN,SHORT_TOKEN,ENV.IG_APP_SECRET,ENV.INSIGHTS_TOKEN_KEY,UID,HANDLE,seeded.token_cipher].some(s=>logged.join("\n").includes(s)));

{
 seedIg();tokens[0].provider_api=null;tokens[0].key_id=seeded.key_id.split(":").at(-1);
 r=await tokenPost(ids);
 check("existing untagged Instagram grants refresh safely into the rollback-fenced namespace",r.status===200&&tokens[0].provider_api==="instagram_graph_v25"&&tokens[0].key_id.startsWith("instagram-v25:")&&tokens[0].grant_revision!==seeded.grant_revision);
}

{
 seedIg();tokens=[{...seeded}];r=await tokenPost({...ids,provider_api:undefined});
 check("an old service caller cannot silently consume a newly tagged Instagram grant",r.status===409&&(await r.json()).error==="unsupported_provider");
 r=await tokenPost(ids);const value=await r.json();
 check("the service receives the exact Instagram API family and revision required for an atomic metrics write",r.status===200&&value.provider_api==="instagram_graph_v25"&&value.grant_revision===seeded.grant_revision);
}
{
 const seedLegacy=()=>{seedTt();tokens[0].provider_api=null;tokens[0].key_id=ttSeed.key_id.split(":").at(-1);};
 ENV.TT_REFRESH_URL="https://business-fixture.invalid/refresh";
 seedLegacy();r=await tokenPost({...ttIds,provider_api:undefined});let value=await r.json();
 check("legacy Business fixture refresh only releases a token after revision-fenced encrypted persistence",r.status===200&&value.grant_revision!==ttSeed.grant_revision&&value.grant_revision===tokens[0].grant_revision&&value.access_token==="SYNTHETIC_LEGACY_REFRESHED"&&!JSON.stringify(tokens[0]).includes("SYNTHETIC_LEGACY_REFRESHED"));
 seedLegacy();const newer=crypto.randomUUID();tokenPatchHook=(_url,patch)=>{if(patch.token_cipher){tokens=[{...ttSeed,grant_revision:newer}];tokenPatchHook=null;}return null;};
 r=await tokenPost({...ttIds,provider_api:undefined});
 check("a legacy refresh cannot overwrite a replacement Display grant",r.status===503&&tokens[0].grant_revision===newer&&tokens[0].provider_api==="tiktok_display_v2");
 seedLegacy();ttLegacyRefresh=()=>{throw Error(ENV.TT_CLIENT_SECRET);};r=await tokenPost({...ttIds,provider_api:undefined});const before=calls.filter(c=>c.u===ENV.TT_REFRESH_URL).length;
 const retry=await tokenPost({...ttIds,provider_api:undefined});
 check("an ambiguous legacy refresh cannot automatically rotate again",r.status===409&&retry.status===409&&tokens[0].refresh_state==="uncertain"&&calls.filter(c=>c.u===ENV.TT_REFRESH_URL).length===before);
 delete ENV.TT_REFRESH_URL;
}

// ── Existing secret-name compatibility. All keys are invented fixtures. ───────
{
 const saved={...ENV};
 try {
  reset();delete ENV.TT_CLIENT_KEY;delete ENV.TT_CLIENT_SECRET;
  ENV.TIKTOK_CLIENT_KEY="alias-key-FIXTURE";ENV.tiktok_client_secret="alias-secret-FIXTURE";
  ttExchange=()=>({status:200,body:TT_GRANT});ttMe=goodTtMe;ttList=goodTtList;ttRefresh=goodTtRefresh;ttRevoke=goodTtRevoke;
  const started=await startTt();
  check("existing mixed-case secrets build the official authorization URL without revealing the secret",started.r.status===200&&new URL(started.url).searchParams.get("client_key")===ENV.TIKTOK_CLIENT_KEY&&!started.url.includes(ENV.tiktok_client_secret));
  r=await get(`/tt?code=fixture&state=${started.state}`);
  const exchange=calls.find(c=>c.u.includes("/v2/oauth/token/"));
  check("alias-backed code exchange uses the same resolved credential pair",loc(r)==="https://lynxr.io/?insights=connected&platform=tiktok"&&new URLSearchParams(exchange?.body).get("client_secret")===ENV.tiktok_client_secret);
  tokens[0].expires_at=new Date(Date.now()+60000).toISOString();r=await tokenPost(ttIds);
  const refresh=calls.filter(c=>c.u.includes("/v2/oauth/token/")).at(-1);
  check("alias-backed refresh keeps the official lifecycle and encrypted persistence",r.status===200&&new URLSearchParams(refresh?.body).get("client_key")===ENV.TIKTOK_CLIENT_KEY&&tokens[0].grant_revision);
  r=await post("",{action:"disconnect",platform:"tiktok",handle:HANDLE});
  const revoke=calls.find(c=>c.u.includes("/v2/oauth/revoke/"));
  check("alias-backed disconnect uses the same app credentials and removes the private grant",r.status===200&&tokens.length===0&&new URLSearchParams(revoke?.body).get("client_secret")===ENV.tiktok_client_secret);
  reset();ENV.TT_CLIENT_KEY="partial-canonical-FIXTURE";let rejected=await startTt();
  check("partial canonical credentials never mix with a complete legacy pair",rejected.r.status===409&&states.length===0);
  delete ENV.TT_CLIENT_KEY;ENV.tiktok_client_key="conflicting-alias-FIXTURE";rejected=await startTt();
  check("ambiguous alias keys refuse authorization without choosing an app",rejected.r.status===409&&states.length===0);
  delete ENV.tiktok_client_key;
  const scopes=ENV.TT_SCOPES;delete ENV.TT_SCOPES;rejected=await startTt();
  check("aliases do not authorize guessed or missing scopes",rejected.r.status===409&&states.length===0);ENV.TT_SCOPES=scopes;
  const mode=ENV.TT_API_MODE;delete ENV.TT_API_MODE;rejected=await startTt();
  check("aliases do not bypass explicit Display mode",rejected.r.status===409&&states.length===0);ENV.TT_API_MODE=mode;
  const vault=ENV.INSIGHTS_TOKEN_KEY;delete ENV.INSIGHTS_TOKEN_KEY;rejected=await startTt();
  check("aliases do not bypass the valid private vault-key requirement",rejected.r.status===409&&states.length===0);ENV.INSIGHTS_TOKEN_KEY=vault;
  check("alias configuration errors never log either credential",![ENV.TIKTOK_CLIENT_KEY,ENV.tiktok_client_secret,"partial-canonical-FIXTURE","conflicting-alias-FIXTURE"].some(value=>logged.join("\n").includes(value)));
 } finally {for(const name of Object.keys(ENV))delete ENV[name];Object.assign(ENV,saved);}
}

// ── 14. nothing else routes ──────────────────────────────────────────────────────────────────────
r = await get("/nonsense");
check("an unknown route -> 404", r.status === 404);
r = await fn(new Request(BASE, { method: "GET" }));
check("GET on the bare function is refused", r.status === 405);

process.stdout.write(results.join("\n") + "\n");   // console.log is captured above, so print directly
const failed = results.filter((x) => x.startsWith("FAIL")).length;
process.stdout.write(failed ? `\n${failed} FAILED\n` : `\nall ${results.length} checks passed\n`);
process.exit(failed ? 1 : 0);
