import { test } from "node:test";
import assert from "node:assert/strict";
import {
  researchEnabled,
  validatePreparation,
  historicalPreparations,
} from "../src/historical-preparations";
import { newProject } from "../src/studio/model";
import { randomUUID } from "node:crypto";
const owner = "owner-a",
  id = randomUUID();
const preparation = {
  version: "historical-format-preparation-v1",
  id,
  owner_id: owner,
  sha256: "a".repeat(64),
  production_job: false,
  provider_calls: 0,
  provenance: {
    source_beats: null,
    source_transcript: null,
    generation_authorized: false,
    media_processing_allowed: false,
  },
  adaptation: {
    id,
    status: "done",
    brandId: "owned",
    noteKind: "manual_research_preparation",
    formatEvidence: { source_beats: null },
    adaptation: {
      hook: "My opening",
      cta: "Try this",
      beats: [{ say: "My words", do: "My footage", t: "0-5s" }],
    },
  },
};
const session = async () => ({
  user: { id: owner },
  access_token: "offline-test-only",
});
test("research bridge is disabled for production, nonlocal and wrong origin builds", async () => {
  assert.equal(researchEnabled("1", "http://127.0.0.1:54421"), true);
  for (const url of [
    "https://project.supabase.co",
    "http://localhost:54421",
    "http://127.0.0.1:54421@evil.invalid",
  ])
    assert.equal(researchEnabled("1", url), false);
  assert.equal(researchEnabled(undefined, "http://127.0.0.1:54421"), false);
  await assert.rejects(
    historicalPreparations(
      owner,
      session,
      (() => {
        throw Error("must not fetch");
      }) as typeof fetch,
      false,
    ),
  );
});
test("forged owner, source rights, generation and malformed structures fail closed", () => {
  assert.equal(validatePreparation(preparation, owner).id, id);
  for (const p of [
    { ...preparation, owner_id: "owner-b" },
    { ...preparation, production_job: true },
    { ...preparation, provider_calls: 1 },
    {
      ...preparation,
      provenance: { ...preparation.provenance, generation_authorized: true },
    },
    {
      ...preparation,
      adaptation: {
        ...preparation.adaptation,
        adaptation: { hook: "x", cta: "y", beats: [null] },
      },
    },
    {
      ...preparation,
      adaptation: {
        ...preparation.adaptation,
        adaptation: { hook: " ", cta: "y", beats: [] },
      },
    },
  ])
    assert.throws(() => validatePreparation(p, owner));
});
test("fixed read-only endpoint and account changes cannot return another owner scripts", async () => {
  let calls = 0;
  const fetcher = (async (url, init) => {
    calls++;
    assert.equal(url, "http://127.0.0.1:8768/api/preparations");
    assert.equal(init?.method, undefined);
    assert.equal(init?.redirect, "error");
    return new Response(
      JSON.stringify({ owner_id: owner, preparations: [preparation] }),
    );
  }) as typeof fetch;
  assert.equal(
    (await historicalPreparations(owner, session, fetcher, true)).length,
    1,
  );
  assert.equal(calls, 1);
  let checks = 0;
  await assert.rejects(
    historicalPreparations(
      owner,
      async () => ({
        user: { id: ++checks === 1 ? owner : "owner-b" },
        access_token: "offline",
      }),
      fetcher,
      true,
    ),
    /account changed/,
  );
  await assert.rejects(
    historicalPreparations(
      owner,
      session,
      (async () =>
        new Response(
          JSON.stringify({ owner_id: "owner-b", preparations: [preparation] }),
        )) as typeof fetch,
      true,
    ),
  );
});
test("manual preparation uses existing Studio project contract without invented source structure", () => {
  const p = validatePreparation(preparation, owner);
  const project = newProject(
    owner,
    p.adaptation,
    "My script",
    randomUUID,
    "2026-12-10T00:00:00Z",
  );
  assert.equal(project.ownerId, owner);
  assert.equal(project.takes.length, 0);
  assert.ok(project.shots.some((s) => s.spoken === "My words"));
  assert.equal(
    (project.script.snapshot.formatEvidence as { source_beats: null })
      .source_beats,
    null,
  );
});
