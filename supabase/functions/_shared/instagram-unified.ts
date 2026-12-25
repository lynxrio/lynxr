// Server-only Meta Instagram API with Unified Login (Facebook Login for Business).
// Docs: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
// Uses Meta App ID + App Secret + config_id. Never expose credentials or tokens to clients.

export const UNIFIED_GRAPH_VERSION = "v22.0";
export const UNIFIED_API_FAMILY = "instagram_unified_login";

export const UNIFIED_SUPPORTED_PERMISSIONS = [
  "instagram_basic",
  "instagram_manage_messages",
  "instagram_content_publish",
  "instagram_manage_comments",
  "instagram_manage_insights",
] as const;

export const UNIFIED_CORE_PERMISSIONS = [
  "instagram_basic",
  "instagram_manage_insights",
] as const;

export type UnifiedPermission = (typeof UNIFIED_SUPPORTED_PERMISSIONS)[number];

export class InstagramUnifiedFailure extends Error {
  readonly kind:
    | "configuration"
    | "scope"
    | "identity"
    | "expired"
    | "denied"
    | "rate_limit"
    | "media_invalid"
    | "duplicate_publish"
    | "unavailable"
    | "incompatible";
  readonly uncertain: boolean;

  constructor(kind: InstagramUnifiedFailure["kind"], uncertain = false) {
    super(`Instagram Unified Login ${kind}.`);
    this.name = "InstagramUnifiedFailure";
    this.kind = kind;
    this.uncertain = uncertain;
  }
}

export type AssignedInstagramAccount = {
  id: string;
  username: string;
};

export type UnifiedAccountDiscovery = {
  clientBusinessId: string;
  accounts: AssignedInstagramAccount[];
};

export type UnifiedTokenResult = {
  accessToken: string;
  tokenType: string;
  expiresAt: string | null;
  scopes: string[];
};

export type ReelContainerStatus = "IN_PROGRESS" | "FINISHED" | "ERROR" | "EXPIRED" | "PUBLISHED";

export type NormalizedInstagramMetrics = {
  platform: "instagram";
  apiFamily: typeof UNIFIED_API_FAMILY;
  mediaId: string;
  observedAt: string;
  metrics: {
    reach: number | null;
    views: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    saved: number | null;
  };
  notes: {
    viewsDefinition: "meta_views_or_plays";
    comparableToTikTokViews: false;
  };
};

export type AccountInsightsSnapshot = {
  platform: "instagram";
  apiFamily: typeof UNIFIED_API_FAMILY;
  igAccountId: string;
  observedAt: string;
  period: "day";
  metrics: {
    reach: number | null;
    profileViews: number | null;
    accountsEngaged: number | null;
    totalInteractions: number | null;
  };
};

const object = (v: unknown): v is Record<string, any> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

const bounded = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);

const safeCount = (v: unknown): number | null =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;

function losslessId(v: unknown): string {
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return String(v);
  if (typeof v !== "string" || !/^[0-9]{1,32}$/.test(v)) {
    throw new InstagramUnifiedFailure("identity");
  }
  return v;
}

function validateGraphVersion(version: string): string {
  if (!/^v[0-9]{2}\.[0-9]$/.test(version)) throw new InstagramUnifiedFailure("configuration");
  return version;
}

function validateHttpsMediaUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new InstagramUnifiedFailure("media_invalid");
  }
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.hash ||
    /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(u.hostname)
  ) {
    throw new InstagramUnifiedFailure("media_invalid");
  }
  return u.href;
}

export function instagramUnifiedLogin(
  config: {
    appId: string;
    appSecret: string;
    configId: string;
    redirectUri: string;
    graphVersion?: string;
  },
  transport: typeof fetch = fetch,
  clock: () => number = Date.now,
) {
  const version = validateGraphVersion(config.graphVersion ?? UNIFIED_GRAPH_VERSION);
  if (!/^[0-9]{1,32}$/.test(config.appId)) throw new InstagramUnifiedFailure("configuration");
  if (!bounded(config.appSecret, 1024)) throw new InstagramUnifiedFailure("configuration");
  if (!/^[0-9]{1,32}$/.test(config.configId)) throw new InstagramUnifiedFailure("configuration");

  let callback: URL;
  try {
    callback = new URL(config.redirectUri);
  } catch {
    throw new InstagramUnifiedFailure("configuration");
  }
  if (
    callback.protocol !== "https:" ||
    callback.username ||
    callback.password ||
    callback.port ||
    callback.search ||
    callback.hash
  ) {
    throw new InstagramUnifiedFailure("configuration");
  }

  const graphBase = `https://graph.facebook.com/${version}`;

  async function request(url: string, init: RequestInit = {}): Promise<Record<string, any>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await transport(url, {
        ...init,
        redirect: "error",
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.redirected || Number(response.headers.get("content-length")) > 1_000_000) {
        await response.body?.cancel();
        throw new InstagramUnifiedFailure("incompatible", true);
      }
      const reader = response.body?.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (reader) {
        try {
          while (true) {
            const next = await reader.read();
            if (next.done) break;
            bytes += next.value.length;
            if (bytes > 1_000_000) {
              await reader.cancel();
              throw new InstagramUnifiedFailure("incompatible", true);
            }
            chunks.push(next.value);
          }
        } finally {
          reader.releaseLock();
        }
      }
      const data = new Uint8Array(bytes);
      let offset = 0;
      for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.length;
      }
      let body: any;
      try {
        body = JSON.parse(new TextDecoder().decode(data));
      } catch {
        throw new InstagramUnifiedFailure("incompatible", true);
      }
      if (!response.ok || body?.error) {
        const code = Number(body?.error?.code ?? body?.code);
        if (response.status === 429 || [4, 17, 32, 613].includes(code)) {
          throw new InstagramUnifiedFailure("rate_limit", false);
        }
        if (response.status >= 500) {
          throw new InstagramUnifiedFailure("unavailable", true);
        }
        if (code === 190) throw new InstagramUnifiedFailure("expired");
        if (code === 10 || (Number.isInteger(code) && code >= 200 && code <= 299)) {
          throw new InstagramUnifiedFailure("denied");
        }
        throw new InstagramUnifiedFailure("incompatible");
      }
      if (!object(body)) throw new InstagramUnifiedFailure("incompatible");
      return body;
    } catch (e) {
      if (e instanceof InstagramUnifiedFailure) throw e;
      throw new InstagramUnifiedFailure("unavailable", true);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    version,
    /** Official configuration-based Facebook Login for Business URL for Instagram Unified Login. */
    authorizationUrl(state: string): string {
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(state)) {
        throw new InstagramUnifiedFailure("configuration");
      }
      const params = new URLSearchParams({
        client_id: config.appId,
        config_id: config.configId,
        redirect_uri: config.redirectUri,
        response_type: "code",
        override_default_response_type: "true",
        state,
      });
      return `https://www.facebook.com/${version}/dialog/oauth?${params}`;
    },

    /** Exchange code server-side using Meta App ID + App Secret (NOT Instagram app credentials). */
    async exchangeCode(code: string): Promise<UnifiedTokenResult> {
      if (!bounded(code, 2048)) throw new InstagramUnifiedFailure("configuration");
      const url = `${graphBase}/oauth/access_token?` + new URLSearchParams({
        client_id: config.appId,
        client_secret: config.appSecret,
        redirect_uri: config.redirectUri,
        code,
      });
      const body = await request(url, { method: "GET" });
      if (!bounded(body.access_token, 8192)) throw new InstagramUnifiedFailure("incompatible");
      const tokenType = typeof body.token_type === "string" ? body.token_type.toLowerCase() : "bearer";
      // Business Integration System User tokens may omit expires_in (non-expiring until revoked).
      let expiresAt: string | null = null;
      if (body.expires_in !== undefined && body.expires_in !== null) {
        if (!Number.isSafeInteger(body.expires_in) || body.expires_in <= 0 || body.expires_in > 366 * 86400) {
          throw new InstagramUnifiedFailure("incompatible");
        }
        expiresAt = new Date(clock() + body.expires_in * 1000).toISOString();
      }
      return { accessToken: body.access_token, tokenType, expiresAt, scopes: [] };
    },

    /** Retrieve client_business_id and all assigned Instagram professional accounts. */
    async discoverAccounts(accessToken: string): Promise<UnifiedAccountDiscovery> {
      if (!bounded(accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const me = await request(`${graphBase}/me?` + new URLSearchParams({
        fields: "client_business_id",
        access_token: accessToken,
      }));
      const clientBusinessId = losslessId(me.client_business_id);

      const assigned = await request(`${graphBase}/me/assigned_instagram_accounts?` + new URLSearchParams({
        fields: "id,username",
        access_token: accessToken,
      }));
      if (!Array.isArray(assigned.data) || assigned.data.length === 0) {
        throw new InstagramUnifiedFailure("identity");
      }
      const accounts: AssignedInstagramAccount[] = [];
      const seen = new Set<string>();
      for (const row of assigned.data) {
        if (!object(row)) throw new InstagramUnifiedFailure("incompatible");
        const id = losslessId(row.id);
        if (seen.has(id)) continue;
        const username = typeof row.username === "string" ? row.username.trim().toLowerCase() : "";
        if (!/^[a-z0-9._]{1,30}$/.test(username)) throw new InstagramUnifiedFailure("identity");
        seen.add(id);
        accounts.push({ id, username });
      }
      if (!accounts.length) throw new InstagramUnifiedFailure("identity");
      return { clientBusinessId, accounts };
    },

    /** Verify token validity, expiration, and granted scopes via Meta debug_token. */
    async inspectToken(accessToken: string): Promise<{ isValid: boolean; expiresAt: string | null; scopes: string[] }> {
      if (!bounded(accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const appToken = `${config.appId}|${config.appSecret}`;
      const body = await request(`${graphBase}/debug_token?` + new URLSearchParams({
        input_token: accessToken,
        access_token: appToken,
      }));
      const d = body.data;
      if (!object(d)) throw new InstagramUnifiedFailure("incompatible");
      const isValid = d.is_valid === true;
      const expSec = Number(d.expires_at);
      const expiresAt = Number.isSafeInteger(expSec) && expSec > 0 ? new Date(expSec * 1000).toISOString() : null;
      const scopes = Array.isArray(d.scopes) ? d.scopes.filter((s: unknown): s is string => typeof s === "string") : [];
      return { isValid, expiresAt, scopes };
    },

    /** Create an Instagram Reels media container (does NOT publish yet). */
    async createReelContainer(input: {
      igAccountId: string;
      accessToken: string;
      videoUrl: string;
      caption?: string;
      shareToFeed?: boolean;
    }): Promise<{ containerId: string }> {
      const igId = losslessId(input.igAccountId);
      if (!bounded(input.accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const videoUrl = validateHttpsMediaUrl(input.videoUrl);
      const caption = input.caption ?? "";
      if (typeof caption !== "string" || caption.length > 2200) {
        throw new InstagramUnifiedFailure("media_invalid");
      }
      const body = new URLSearchParams({
        media_type: "REELS",
        video_url: videoUrl,
        caption,
        share_to_feed: input.shareToFeed === false ? "false" : "true",
        access_token: input.accessToken,
      });
      const res = await request(`${graphBase}/${igId}/media`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      return { containerId: losslessId(res.id) };
    },

    /** Poll container processing status before publishing. */
    async getContainerStatus(input: {
      containerId: string;
      accessToken: string;
    }): Promise<{ status: ReelContainerStatus }> {
      const cid = losslessId(input.containerId);
      if (!bounded(input.accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const res = await request(`${graphBase}/${cid}?` + new URLSearchParams({
        fields: "status_code,status",
        access_token: input.accessToken,
      }));
      const code = String(res.status_code ?? "").toUpperCase();
      if (!["IN_PROGRESS", "FINISHED", "ERROR", "EXPIRED", "PUBLISHED"].includes(code)) {
        throw new InstagramUnifiedFailure("incompatible");
      }
      return { status: code as ReelContainerStatus };
    },

    /** Publish a FINISHED container after explicit confirmation; refuses already-published state. */
    async publishReelContainer(input: {
      igAccountId: string;
      containerId: string;
      accessToken: string;
      confirmed: boolean;
      alreadyPublishedMediaId?: string | null;
    }): Promise<{ mediaId: string }> {
      if (input.confirmed !== true) throw new InstagramUnifiedFailure("denied");
      if (input.alreadyPublishedMediaId) throw new InstagramUnifiedFailure("duplicate_publish");
      const igId = losslessId(input.igAccountId);
      const cid = losslessId(input.containerId);
      if (!bounded(input.accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const body = new URLSearchParams({
        creation_id: cid,
        access_token: input.accessToken,
      });
      const res = await request(`${graphBase}/${igId}/media_publish`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      return { mediaId: losslessId(res.id) };
    },

    /** Retrieve published media permalink when available. */
    async getMediaPermalink(input: {
      mediaId: string;
      accessToken: string;
    }): Promise<{ id: string; permalink: string | null; timestamp: string | null }> {
      const mid = losslessId(input.mediaId);
      if (!bounded(input.accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const res = await request(`${graphBase}/${mid}?` + new URLSearchParams({
        fields: "id,permalink,timestamp",
        access_token: input.accessToken,
      }));
      const permalink =
        typeof res.permalink === "string" && res.permalink.startsWith("https://")
          ? res.permalink
          : null;
      const timestamp = typeof res.timestamp === "string" ? res.timestamp : null;
      return { id: losslessId(res.id), permalink, timestamp };
    },

    /** Retrieve normalized media insights; keeps unavailable metrics strictly null. */
    async getMediaInsights(input: {
      mediaId: string;
      accessToken: string;
    }): Promise<NormalizedInstagramMetrics> {
      const mid = losslessId(input.mediaId);
      if (!bounded(input.accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const res = await request(`${graphBase}/${mid}/insights?` + new URLSearchParams({
        metric: "reach,views,likes,comments,shares,saved",
        access_token: input.accessToken,
      }));
      const byName: Record<string, number | null> = {};
      if (Array.isArray(res.data)) {
        for (const item of res.data) {
          if (!object(item) || typeof item.name !== "string") continue;
          const val = item.values?.[0]?.value;
          byName[item.name] = safeCount(val);
        }
      }
      return {
        platform: "instagram",
        apiFamily: UNIFIED_API_FAMILY,
        mediaId: mid,
        observedAt: new Date(clock()).toISOString(),
        metrics: {
          reach: byName.reach ?? null,
          views: byName.views ?? null,
          likes: byName.likes ?? null,
          comments: byName.comments ?? null,
          shares: byName.shares ?? null,
          saved: byName.saved ?? null,
        },
        notes: {
          viewsDefinition: "meta_views_or_plays",
          comparableToTikTokViews: false,
        },
      };
    },

    /** Retrieve account-level insights snapshot; keeps unavailable metrics strictly null. */
    async getAccountInsights(input: {
      igAccountId: string;
      accessToken: string;
    }): Promise<AccountInsightsSnapshot> {
      const igId = losslessId(input.igAccountId);
      if (!bounded(input.accessToken, 8192)) throw new InstagramUnifiedFailure("configuration");
      const res = await request(`${graphBase}/${igId}/insights?` + new URLSearchParams({
        metric: "reach,profile_views,accounts_engaged,total_interactions",
        period: "day",
        access_token: input.accessToken,
      }));
      const byName: Record<string, number | null> = {};
      if (Array.isArray(res.data)) {
        for (const item of res.data) {
          if (!object(item) || typeof item.name !== "string") continue;
          const val = item.values?.[0]?.value ?? item.total_value?.value;
          byName[item.name] = safeCount(val);
        }
      }
      return {
        platform: "instagram",
        apiFamily: UNIFIED_API_FAMILY,
        igAccountId: igId,
        observedAt: new Date(clock()).toISOString(),
        period: "day",
        metrics: {
          reach: byName.reach ?? null,
          profileViews: byName.profile_views ?? null,
          accountsEngaged: byName.accounts_engaged ?? null,
          totalInteractions: byName.total_interactions ?? null,
        },
      };
    },
  };
}
