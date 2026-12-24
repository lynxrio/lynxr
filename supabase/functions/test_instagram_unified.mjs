// Deterministic offline tests for Meta Instagram API with Unified Login.
//   node supabase/functions/test_instagram_unified.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  instagramUnifiedLogin,
  InstagramUnifiedFailure,
  UNIFIED_GRAPH_VERSION,
  UNIFIED_API_FAMILY,
} from "./_shared/instagram-unified.ts";

const config = {
  appId: "123456789012345",
  appSecret: "SYNTHETIC_META_APP_SECRET",
  configId: "987654321098765",
  redirectUri: "https://esakjfogplfszievvabi.supabase.co/functions/v1/insights-connect/ig",
};
const state = "S".repeat(43);
const now = 1800000000000;

const refuses = (kind, uncertain) => (e) =>
  e instanceof InstagramUnifiedFailure &&
  e.kind === kind &&
  (uncertain === undefined || e.uncertain === uncertain) &&
  !e.message.includes(config.appSecret) &&
  !e.message.includes("SYNTHETIC_TOKEN");

function mockApi(handler) {
  const calls = [];
  const api = instagramUnifiedLogin(
    config,
    async (url, init = {}) => {
      const u = new URL(String(url));
      calls.push({ url: u, init });
      return await handler(u, init, calls.length);
    },
    () => now,
  );
  return { api, calls };
}

test("authorizationUrl uses Facebook Login for Business config_id flow and hides app secret", () => {
  const { api, calls } = mockApi(() => new Response("{}"));
  const url = new URL(api.authorizationUrl(state));
  assert.equal(url.origin, "https://www.facebook.com");
  assert.equal(url.pathname, `/${UNIFIED_GRAPH_VERSION}/dialog/oauth`);
  assert.equal(url.searchParams.get("client_id"), config.appId);
  assert.equal(url.searchParams.get("config_id"), config.configId);
  assert.equal(url.searchParams.get("redirect_uri"), config.redirectUri);
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("override_default_response_type"), "true");
  assert.equal(url.searchParams.get("state"), state);
  assert.ok(!url.href.includes(config.appSecret));
  assert.equal(calls.length, 0);

  assert.throws(() => api.authorizationUrl("short"), refuses("configuration"));
  assert.throws(
    () => instagramUnifiedLogin({ ...config, redirectUri: "http://insecure.example/ig" }),
    refuses("configuration"),
  );
  assert.throws(
    () => instagramUnifiedLogin({ ...config, configId: "invalid" }),
    refuses("configuration"),
  );
});

test("exchangeCode uses Meta App ID + App Secret and supports non-expiring system user tokens", async () => {
  const { api, calls } = mockApi((u) => {
    assert.equal(u.hostname, "graph.facebook.com");
    assert.equal(u.pathname, `/${UNIFIED_GRAPH_VERSION}/oauth/access_token`);
    assert.equal(u.searchParams.get("client_id"), config.appId);
    assert.equal(u.searchParams.get("client_secret"), config.appSecret);
    assert.equal(u.searchParams.get("code"), "SYNTHETIC_CODE");
    return Response.json({ access_token: "SYNTHETIC_TOKEN", token_type: "bearer" });
  });
  const res = await api.exchangeCode("SYNTHETIC_CODE");
  assert.equal(res.accessToken, "SYNTHETIC_TOKEN");
  assert.equal(res.expiresAt, null);
  assert.equal(calls.length, 1);
});

test("discoverAccounts retrieves client_business_id and multiple deduplicated assigned accounts", async () => {
  const { api, calls } = mockApi((u) => {
    if (u.pathname.endsWith("/me")) {
      assert.equal(u.searchParams.get("fields"), "client_business_id");
      return Response.json({ client_business_id: "555666777888999" });
    }
    if (u.pathname.endsWith("/me/assigned_instagram_accounts")) {
      assert.equal(u.searchParams.get("fields"), "id,username");
      return Response.json({
        data: [
          { id: "17841400000000001", username: "Creator.One" },
          { id: "17841400000000002", username: "creator_two" },
          { id: "17841400000000001", username: "Creator.One" },
        ],
      });
    }
    throw new Error("unexpected " + u.pathname);
  });

  const discovery = await api.discoverAccounts("SYNTHETIC_TOKEN");
  assert.equal(discovery.clientBusinessId, "555666777888999");
  assert.deepEqual(discovery.accounts, [
    { id: "17841400000000001", username: "creator.one" },
    { id: "17841400000000002", username: "creator_two" },
  ]);
  assert.equal(calls.length, 2);
});

test("discoverAccounts fails closed when no Instagram accounts are assigned", async () => {
  const { api } = mockApi((u) => {
    if (u.pathname.endsWith("/me")) return Response.json({ client_business_id: "555" });
    return Response.json({ data: [] });
  });
  await assert.rejects(api.discoverAccounts("SYNTHETIC_TOKEN"), refuses("identity"));
});

test("inspectToken reads validity, expiration, and granted scopes", async () => {
  const exp = Math.floor(now / 1000) + 3600;
  const { api } = mockApi((u) => {
    assert.equal(u.pathname, `/${UNIFIED_GRAPH_VERSION}/debug_token`);
    return Response.json({
      data: {
        is_valid: true,
        expires_at: exp,
        scopes: ["instagram_basic", "instagram_manage_insights", "instagram_content_publish"],
      },
    });
  });
  const info = await api.inspectToken("SYNTHETIC_TOKEN");
  assert.equal(info.isValid, true);
  assert.equal(info.expiresAt, new Date(exp * 1000).toISOString());
  assert.equal(info.scopes.length, 3);
});

test("Reels publish lifecycle enforces HTTPS media, explicit confirmation, duplicate prevention, and permalink", async () => {
  const { api } = mockApi((u, init) => {
    if (u.pathname.endsWith("/17841400000000001/media") && init.method === "POST") {
      return Response.json({ id: "9000000000000001" });
    }
    if (u.pathname.endsWith("/9000000000000001") && init.method !== "POST") {
      return Response.json({ status_code: "FINISHED" });
    }
    if (u.pathname.endsWith("/17841400000000001/media_publish") && init.method === "POST") {
      return Response.json({ id: "8000000000000001" });
    }
    if (u.pathname.endsWith("/8000000000000001")) {
      return Response.json({ id: "8000000000000001", permalink: "https://www.instagram.com/reel/AbCdEf/", timestamp: "2026-12-23T00:00:00+0000" });
    }
    throw new Error("unexpected " + u.pathname);
  });

  await assert.rejects(
    api.createReelContainer({ igAccountId: "17841400000000001", accessToken: "SYNTHETIC_TOKEN", videoUrl: "http://cdn.example.com/v.mp4" }),
    refuses("media_invalid"),
  );
  await assert.rejects(
    api.createReelContainer({ igAccountId: "17841400000000001", accessToken: "SYNTHETIC_TOKEN", videoUrl: "https://localhost/v.mp4" }),
    refuses("media_invalid"),
  );

  const created = await api.createReelContainer({
    igAccountId: "17841400000000001",
    accessToken: "SYNTHETIC_TOKEN",
    videoUrl: "https://cdn.lynxr.io/exports/video.mp4",
    caption: "Testing Reels publishing",
  });
  assert.equal(created.containerId, "9000000000000001");

  const status = await api.getContainerStatus({ containerId: created.containerId, accessToken: "SYNTHETIC_TOKEN" });
  assert.equal(status.status, "FINISHED");

  await assert.rejects(
    api.publishReelContainer({ igAccountId: "17841400000000001", containerId: created.containerId, accessToken: "SYNTHETIC_TOKEN", confirmed: false }),
    refuses("denied"),
  );
  await assert.rejects(
    api.publishReelContainer({ igAccountId: "17841400000000001", containerId: created.containerId, accessToken: "SYNTHETIC_TOKEN", confirmed: true, alreadyPublishedMediaId: "8000000000000001" }),
    refuses("duplicate_publish"),
  );

  const published = await api.publishReelContainer({
    igAccountId: "17841400000000001",
    containerId: created.containerId,
    accessToken: "SYNTHETIC_TOKEN",
    confirmed: true,
  });
  assert.equal(published.mediaId, "8000000000000001");

  const link = await api.getMediaPermalink({ mediaId: published.mediaId, accessToken: "SYNTHETIC_TOKEN" });
  assert.equal(link.permalink, "https://www.instagram.com/reel/AbCdEf/");
});

test("Insights keeps unavailable metrics null and marks views incomparable to TikTok", async () => {
  const { api } = mockApi((u) => {
    if (u.pathname.endsWith("/insights")) {
      return Response.json({
        data: [
          { name: "reach", values: [{ value: 1200 }] },
          { name: "likes", values: [{ value: 95 }] },
          { name: "saved", values: [{ value: 14 }] },
        ],
      });
    }
    throw new Error("unexpected " + u.pathname);
  });
  const res = await api.getMediaInsights({ mediaId: "8000000000000001", accessToken: "SYNTHETIC_TOKEN" });
  assert.equal(res.apiFamily, UNIFIED_API_FAMILY);
  assert.equal(res.metrics.reach, 1200);
  assert.equal(res.metrics.views, null);
  assert.equal(res.metrics.likes, 95);
  assert.equal(res.metrics.comments, null);
  assert.equal(res.metrics.shares, null);
  assert.equal(res.metrics.saved, 14);
  assert.equal(res.notes.comparableToTikTokViews, false);
});

test("rate limits, expired tokens, and lost publish calls sanitize secrets", async () => {
  const rate = mockApi(() => new Response(JSON.stringify({ error: { code: 4, message: config.appSecret } }), { status: 429 }));
  await assert.rejects(rate.api.getContainerStatus({ containerId: "123", accessToken: "SYNTHETIC_TOKEN" }), refuses("rate_limit", false));

  const exp = mockApi(() => new Response(JSON.stringify({ error: { code: 190, message: config.appSecret } }), { status: 400 }));
  await assert.rejects(exp.api.discoverAccounts("SYNTHETIC_TOKEN"), refuses("expired", false));

  const lost = mockApi(() => { throw new Error(config.appSecret + " SYNTHETIC_TOKEN"); });
  await assert.rejects(
    lost.api.publishReelContainer({ igAccountId: "123", containerId: "456", accessToken: "SYNTHETIC_TOKEN", confirmed: true }),
    refuses("unavailable", true),
  );
});
