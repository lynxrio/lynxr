// Server-only Instagram API with Instagram Login. No publishing permission.
export const INSTAGRAM_API = "instagram_graph_v25";
export const INSTAGRAM_SCOPES = ["instagram_business_basic", "instagram_business_manage_insights"] as const;
const object = (v: unknown): v is Record<string, any> => v !== null && typeof v === "object" && !Array.isArray(v);
const bounded = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);
const expiry = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= 366 * 86400;
// A provider int64 must never be rounded into another user's account identifier.
function identifier(v: unknown): string {
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) v = String(v);
  if (typeof v !== "string" || !/^[0-9]{1,32}$/.test(v)) throw new InstagramFailure("identity");
  return v;
}
export class InstagramFailure extends Error {
  readonly kind: "configuration" | "scope" | "identity" | "expired" | "denied" | "unavailable" | "incompatible";
  readonly uncertain: boolean;
  constructor(kind: InstagramFailure["kind"], uncertain = false) {
    super(`Instagram ${kind}.`); this.name = "InstagramFailure"; this.kind = kind; this.uncertain = uncertain;
  }
}
export type InstagramGrant = {accessToken: string; appScopedId: string; scopes: string[]; expiresAt: string};

export function instagramLogin(config: {appId: string; appSecret: string; redirectUri: string}, transport: typeof fetch = fetch, clock: () => number = Date.now) {
  if (!/^[0-9]{1,32}$/.test(config.appId) || !bounded(config.appSecret, 1024)) throw new InstagramFailure("configuration");
  let callback: URL;
  try { callback = new URL(config.redirectUri); } catch { throw new InstagramFailure("configuration"); }
  if (callback.protocol !== "https:" || callback.username || callback.password || callback.port || callback.search || callback.hash) throw new InstagramFailure("configuration");

  async function request(url: string, init: RequestInit = {}): Promise<Record<string, any>> {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await transport(url, {...init, redirect: "error", cache: "no-store", signal: controller.signal});
      if (response.redirected || Number(response.headers.get("content-length")) > 1_000_000) { await response.body?.cancel(); throw new InstagramFailure("incompatible", true); }
      const reader = response.body?.getReader(), chunks: Uint8Array[] = []; let bytes = 0;
      if (reader) {
        try { while (true) { const next = await reader.read(); if (next.done) break;
          bytes += next.value.length; if (bytes > 1_000_000) { await reader.cancel(); throw new InstagramFailure("incompatible", true); } chunks.push(next.value);
        } } finally { reader.releaseLock(); }
      }
      const data = new Uint8Array(bytes); let offset = 0;
      for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
      let body: any;
      try { body = JSON.parse(new TextDecoder().decode(data)); } catch { throw new InstagramFailure("incompatible", true); }
      if (!response.ok || body?.error) {
        const code = body?.error?.code ?? body?.code;
        if (response.status === 429 || response.status >= 500 || [4,17,32,613].includes(code)) throw new InstagramFailure("unavailable", response.status >= 500);
        if (code === 190) throw new InstagramFailure("expired");
        if (code === 10 || Number.isInteger(code) && code >= 200 && code <= 299) throw new InstagramFailure("denied");
        throw new InstagramFailure("incompatible");
      }
      if (!object(body)) throw new InstagramFailure("incompatible");
      return body;
    } catch (e) { if (e instanceof InstagramFailure) throw e; throw new InstagramFailure("unavailable", true); }
    finally { clearTimeout(timer); }
  }
  function longToken(body: Record<string, any>) {
    if (!bounded(body.access_token, 8192) || typeof body.token_type !== "string" || body.token_type.toLowerCase() !== "bearer" || !expiry(body.expires_in)) throw new InstagramFailure("incompatible");
    return {accessToken: body.access_token, expiresAt: new Date(clock() + body.expires_in * 1000).toISOString()};
  }
  function single(body: Record<string, any>): Record<string, any> {
    if (!Object.hasOwn(body, "data")) return body;
    if (!Array.isArray(body.data) || body.data.length !== 1 || !object(body.data[0])) throw new InstagramFailure("incompatible");
    return body.data[0];
  }
  return {
    authorizationUrl(state: string) {
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(state)) throw new InstagramFailure("configuration");
      return "https://www.instagram.com/oauth/authorize?" + new URLSearchParams({client_id: config.appId, redirect_uri: config.redirectUri, response_type: "code", scope: INSTAGRAM_SCOPES.join(","), state});
    },
    async exchange(code: string, expectedHandle: string): Promise<InstagramGrant> {
      if (!bounded(code, 2048) || !/^[a-z0-9._]{1,30}$/.test(expectedHandle)) throw new InstagramFailure("configuration");
      const short = single(await request("https://api.instagram.com/oauth/access_token", {
        method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded"},
        body: new URLSearchParams({client_id: config.appId, client_secret: config.appSecret, grant_type: "authorization_code", redirect_uri: config.redirectUri, code}),
      }));
      if (!bounded(short.access_token, 8192)) throw new InstagramFailure("incompatible");
      const appScopedId = identifier(short.user_id);
      const scopes = typeof short.permissions === "string" ? short.permissions.split(/[,\s]+/) : short.permissions;
      if (!Array.isArray(scopes) || scopes.length > 30 || scopes.some(v => typeof v !== "string" || !/^instagram_business_[a-z_]{1,60}$/.test(v)) || INSTAGRAM_SCOPES.some(v => !scopes.includes(v))) throw new InstagramFailure("scope");
      const granted = [...new Set<string>(scopes)];
      if (granted.join(",").length > 500) throw new InstagramFailure("scope");
      const long = longToken(await request("https://graph.instagram.com/access_token?" + new URLSearchParams({grant_type: "ig_exchange_token", client_secret: config.appSecret, access_token: short.access_token})));
      // `id` is app-scoped; `user_id` on /me is a different professional-account
      // identifier. Do not compare or substitute the latter for the OAuth ID.
      const me = single(await request("https://graph.instagram.com/v25.0/me?" + new URLSearchParams({fields: "id,username", access_token: long.accessToken})));
      if (identifier(me.id) !== appScopedId || typeof me.username !== "string" || me.username.toLowerCase() !== expectedHandle) throw new InstagramFailure("identity");
      return {...long, appScopedId, scopes: granted};
    },
    async refresh(accessToken: string) {
      if (!bounded(accessToken, 8192)) throw new InstagramFailure("configuration");
      return longToken(await request("https://graph.instagram.com/refresh_access_token?" + new URLSearchParams({grant_type: "ig_refresh_token", access_token: accessToken})));
    },
  };
}
