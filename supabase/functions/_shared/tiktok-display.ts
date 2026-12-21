// Server-only official Login Kit / Display API protocol. Never a publishing grant.
// No persistence, logging, client token exposure, Business API or guessed metrics.
const API = "https://open.tiktokapis.com";
export const DISPLAY_API = "tiktok_display_v2";
export const DISPLAY_REQUIRED = ["user.info.basic", "user.info.profile", "video.list"] as const;
const DISPLAY_ALLOWED = [...DISPLAY_REQUIRED, "user.info.stats"];
const VIDEO_FIELDS = ["id", "create_time", "share_url", "video_description", "duration", "title", "view_count", "like_count", "comment_count", "share_count"];
const object = (v: unknown): v is Record<string, any> => v !== null && typeof v === "object" && !Array.isArray(v);
const bounded = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);
const seconds = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= 2 * 366 * 86400;
const handle = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9._]{1,30}$/.test(v);

export class TikTokFailure extends Error {
  readonly kind: "configuration" | "denied" | "expired" | "scope" | "identity" | "unavailable" | "incompatible";
  readonly uncertain: boolean;
  constructor(kind: TikTokFailure["kind"], uncertain = false) {
    // No provider message, URL, log ID, code, token, handle or body is included.
    super(`TikTok ${kind}.`); this.name = "TikTokFailure"; this.kind = kind; this.uncertain = uncertain;
  }
}
export type DisplayGrant = {accessToken: string; refreshToken: string; openId: string; scopes: string[]; expiresAt: string; refreshExpiresAt: string};
export type DisplayVideo = {id: string; url: string | null; caption: string | null; publishedAt: string | null; durationSeconds: number | null; views: number | null; likes: number | null; comments: number | null; shares: number | null};
export type DisplaySnapshot = {
  version: 1; provider: typeof DISPLAY_API; observedAt: string;
  account: {followers: number | null; following: number | null; likes: number | null; publicVideos: number | null};
  videos: DisplayVideo[];
  coverage: {scope: "authorized_account_public_videos"; limit: 100; pages: number; hasMore: boolean; fields: string[]; statisticsAuthorized: boolean};
};
export function displayScopes(raw: unknown): string[] {
  if (typeof raw !== "string" || raw.length > 500) throw new TikTokFailure("configuration");
  const scopes = raw.split(",").map(v => v.trim());
  if (new Set(scopes).size !== scopes.length || scopes.some(v => !DISPLAY_ALLOWED.includes(v as any)) || DISPLAY_REQUIRED.some(v => !scopes.includes(v))) throw new TikTokFailure("configuration");
  return scopes;
}
function count(v: unknown): number | null {
  if (v == null) return null;
  if (!Number.isSafeInteger(v) || (v as number) < 0) throw new TikTokFailure("incompatible");
  return v as number;
}
function video(v: unknown): DisplayVideo {
  if (!object(v) || typeof v.id !== "string" || !/^\d{1,32}$/.test(v.id)) throw new TikTokFailure("incompatible");
  let url: string | null = null;
  if (v.share_url != null) {
    if (!bounded(v.share_url, 2000)) throw new TikTokFailure("incompatible");
    let u: URL;
    try { u = new URL(v.share_url); } catch { throw new TikTokFailure("incompatible"); }
    if (u.protocol !== "https:" || u.hostname !== "www.tiktok.com" || u.port || u.username || u.password || !new RegExp(`^/@[^/]+/video/${v.id}/?$`).test(u.pathname)) throw new TikTokFailure("incompatible");
    // Retain the provider-supplied official path, without tracking parameters.
    url = u.origin + u.pathname;
  }
  const caption = v.video_description ?? v.title ?? null;
  if (caption !== null && (typeof caption !== "string" || caption.length > 5000)) throw new TikTokFailure("incompatible");
  if (v.create_time != null && (!Number.isSafeInteger(v.create_time) || v.create_time < 0 || v.create_time > 253402300799)) throw new TikTokFailure("incompatible");
  if (v.duration != null && (!Number.isFinite(v.duration) || v.duration < 0 || v.duration > 86400)) throw new TikTokFailure("incompatible");
  return {id: v.id, url, caption, publishedAt: v.create_time == null ? null : new Date(v.create_time * 1000).toISOString(), durationSeconds: v.duration ?? null,
    views: count(v.view_count), likes: count(v.like_count), comments: count(v.comment_count), shares: count(v.share_count)};
}

/** Fixed endpoints; an injectable HTTP transport permits no-network contract tests. */
export function tiktokDisplay(config: {clientKey: string; clientSecret: string; redirectUri: string; scopes: string}, transport: typeof fetch = fetch, clock: () => number = Date.now) {
  if (!bounded(config.clientKey, 256) || !bounded(config.clientSecret, 1024)) throw new TikTokFailure("configuration");
  let redirect: URL;
  try { redirect = new URL(config.redirectUri); } catch { throw new TikTokFailure("configuration"); }
  if (redirect.protocol !== "https:" || redirect.username || redirect.password || redirect.port || redirect.hash || redirect.search) throw new TikTokFailure("configuration");
  const requestedScopes = displayScopes(config.scopes);

  async function request(path: string, init: RequestInit, mutation = false, empty = false): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await transport(API + path, {...init, redirect: "error", signal: controller.signal, cache: "no-store"});
      if (response.redirected) throw new TikTokFailure("incompatible", mutation);
      const length = Number(response.headers.get("content-length"));
      if (length > 1_000_000) { await response.body?.cancel(); throw new TikTokFailure("incompatible", mutation); }
      const reader = response.body?.getReader(); let bytes = 0; const chunks: Uint8Array[] = [];
      if (reader) {
        try {
          while (true) { const next = await reader.read(); if (next.done) break; bytes += next.value.length;
            if (bytes > 1_000_000) { await reader.cancel(); throw new TikTokFailure("incompatible", mutation); } chunks.push(next.value); }
        } finally { reader.releaseLock(); }
      }
      const all = new Uint8Array(bytes); let offset = 0;
      for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
      let body: any;
      try { const text = new TextDecoder().decode(all); body = empty && !text ? {} : JSON.parse(text); }
      catch { throw new TikTokFailure("incompatible", mutation); }
      // OAuth errors use a string; Display endpoints use error.code. Neither body
      // text nor arbitrary error identifiers are ever surfaced or logged.
      const error = typeof body?.error === "string" ? body.error : body?.error?.code;
      if (!response.ok || error && error !== "ok") {
        if (response.status >= 500 || response.status === 429 || ["server_error", "temporarily_unavailable", "rate_limit_exceeded"].includes(error)) throw new TikTokFailure("unavailable", mutation);
        if (["invalid_grant", "access_token_invalid"].includes(error)) throw new TikTokFailure("expired");
        if (["access_denied", "scope_not_authorized", "invalid_scope"].includes(error)) throw new TikTokFailure("denied");
        throw new TikTokFailure("incompatible", mutation);
      }
      if (!object(body)) throw new TikTokFailure("incompatible", mutation);
      return body;
    } catch (e) { if (e instanceof TikTokFailure) throw e; throw new TikTokFailure("unavailable", mutation); }
    finally { clearTimeout(timer); }
  }
  const form = (values: Record<string, string>) => ({method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-store"}, body: new URLSearchParams({client_key: config.clientKey, client_secret: config.clientSecret, ...values})});
  function grant(v: any): DisplayGrant {
    if (!bounded(v.access_token, 8192) || !bounded(v.refresh_token, 8192) || !bounded(v.open_id, 64) || typeof v.token_type !== "string" || v.token_type.toLowerCase() !== "bearer" || !seconds(v.expires_in) || !seconds(v.refresh_expires_in) || typeof v.scope !== "string" || v.scope.length > 500) throw new TikTokFailure("incompatible", true);
    const scopes = v.scope.split(",").map((s: string) => s.trim());
    if (DISPLAY_REQUIRED.some(s => !scopes.includes(s))) throw new TikTokFailure("scope");
    return {accessToken: v.access_token, refreshToken: v.refresh_token, openId: v.open_id, scopes,
      expiresAt: new Date(clock() + v.expires_in * 1000).toISOString(), refreshExpiresAt: new Date(clock() + v.refresh_expires_in * 1000).toISOString()};
  }
  const bearer = (g: DisplayGrant) => { if (!bounded(g.accessToken, 8192) || !bounded(g.openId, 64)) throw new TikTokFailure("configuration"); return {Authorization: `Bearer ${g.accessToken}`}; };
  async function identity(g: DisplayGrant, expectedHandle: string) {
    if (!handle(expectedHandle)) throw new TikTokFailure("identity");
    const stats = requestedScopes.includes("user.info.stats") && g.scopes.includes("user.info.stats");
    const fields = ["open_id", "username", ...(stats ? ["follower_count", "following_count", "likes_count", "video_count"] : [])];
    const raw = await request("/v2/user/info/?" + new URLSearchParams({fields: fields.join(",")}), {headers: bearer(g)});
    const user = raw.data?.user;
    if (raw.error?.code !== "ok" || !object(user) || user.open_id !== g.openId || typeof user.username !== "string" || user.username.toLowerCase() !== expectedHandle) throw new TikTokFailure("identity");
    return {account: {followers: stats ? count(user.follower_count) : null, following: stats ? count(user.following_count) : null,
      likes: stats ? count(user.likes_count) : null, publicVideos: stats ? count(user.video_count) : null}, statisticsAuthorized: stats};
  }
  return {
    authorizationUrl(state: string) {
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(state)) throw new TikTokFailure("configuration");
      return "https://www.tiktok.com/v2/auth/authorize/?" + new URLSearchParams({client_key: config.clientKey, response_type: "code", scope: requestedScopes.join(","), redirect_uri: config.redirectUri, state});
    },
    async exchange(code: string, codeVerifier?: string): Promise<DisplayGrant> {
      if (!bounded(code, 2048) || codeVerifier !== undefined && !/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)) throw new TikTokFailure("configuration");
      // This method supports SDK-provided PKCE; it does not invent a native SDK flow.
      return grant(await request("/v2/oauth/token/", form({code, grant_type: "authorization_code", redirect_uri: config.redirectUri, ...(codeVerifier ? {code_verifier: codeVerifier} : {})}), true));
    },
    async refresh(previous: DisplayGrant): Promise<DisplayGrant> {
      if (!bounded(previous.refreshToken, 8192)) throw new TikTokFailure("configuration");
      const next = grant(await request("/v2/oauth/token/", form({grant_type: "refresh_token", refresh_token: previous.refreshToken}), true));
      if (next.openId !== previous.openId) throw new TikTokFailure("identity", true);
      return next;
    },
    async revoke(g: DisplayGrant): Promise<void> {
      bearer(g); await request("/v2/oauth/revoke/", form({token: g.accessToken}), true, true);
    },
    identity,
    async snapshot(g: DisplayGrant, expectedHandle: string): Promise<DisplaySnapshot> {
      if (DISPLAY_REQUIRED.some(s => !g.scopes.includes(s))) throw new TikTokFailure("scope");
      const profile = await identity(g, expectedHandle);
      const videos: DisplayVideo[] = [], ids = new Set<string>(), cursors = new Set<number>();
      let cursor: number | undefined, hasMore = true, pages = 0;
      for (; pages < 5 && hasMore; ) {
        const raw = await request("/v2/video/list/?" + new URLSearchParams({fields: VIDEO_FIELDS.join(",")}), {method: "POST", headers: {...bearer(g), "Content-Type": "application/json"}, body: JSON.stringify({max_count: 20, ...(cursor !== undefined ? {cursor} : {})})});
        const data = raw.data;
        if (raw.error?.code !== "ok" || !object(data) || !Array.isArray(data.videos) || data.videos.length > 20 || typeof data.has_more !== "boolean" || data.has_more && (!Number.isSafeInteger(data.cursor) || data.cursor < 0 || cursors.has(data.cursor))) throw new TikTokFailure("incompatible");
        for (const row of data.videos) { const item = video(row); if (!ids.has(item.id)) { ids.add(item.id); videos.push(item); } }
        pages++; hasMore = data.has_more;
        if (hasMore) { cursor = data.cursor; cursors.add(cursor!); }
      }
      return {version: 1, provider: DISPLAY_API, observedAt: new Date(clock()).toISOString(), account: profile.account, videos,
        coverage: {scope: "authorized_account_public_videos", limit: 100, pages, hasMore, fields: [...VIDEO_FIELDS], statisticsAuthorized: profile.statisticsAuthorized}};
    },
  };
}
