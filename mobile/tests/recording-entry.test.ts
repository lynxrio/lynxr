import test from "node:test";
import assert from "node:assert/strict";
import { openRecordingProject } from "../src/studio/open-project";
import { newProject } from "../src/studio/model";
import type { Adaptation } from "../src/contracts";
import {
  originalScript,
  recordingLink,
  recordingScriptId,
} from "../../shared/product";
import { routeAuthLink } from "../src/auth-link";
const owner = "10000000-0000-4000-8000-000000000001";
const job: Adaptation = {
  id: "cloud-script-1",
  status: "done",
  adaptation: {
    hook: "Authored recording fixture.",
    beats: [{ t: "0-3s", say: "Test words.", do: "Test scene." }],
    cta: "End.",
  },
};
const now = "2026-12-12T12:00:00Z";
function args() {
  let next = 0;
  return {
    owner,
    job,
    title: "Authored fixture",
    isCurrent: () => true,
    id: () => `20000000-0000-4000-8000-${String(++next).padStart(12, "0")}`,
    now,
  };
}
test("recording entry reuses existing project without rewriting its snapshot or media", async () => {
  const input = args(),
    existing = newProject(owner, job, "Saved snapshot", input.id, now);
  existing.script.snapshot.adaptation!.hook = "Earlier saved words";
  const bytes = JSON.stringify(existing);
  let saves = 0;
  const result = await openRecordingProject({
    ...input,
    api: {
      list: async () => [existing],
      save: async (p) => {
        saves++;
        return p;
      },
    },
  });
  assert.equal(result.id, existing.id);
  assert.equal(JSON.stringify(existing), bytes);
  assert.equal(saves, 0);
});
test("recording entry creates a local snapshot only for a ready script", async () => {
  const input = args();
  let saves = 0;
  const result = await openRecordingProject({
    ...input,
    api: {
      list: async () => [],
      save: async (p, create) => {
        assert.equal(create, true);
        assert.equal(p.ownerId, owner);
        saves++;
        return p;
      },
    },
  });
  assert.equal(result.script.id, job.id);
  assert.ok(result.shots.length);
  assert.equal(saves, 1);
  await assert.rejects(
    openRecordingProject({
      ...input,
      job: { ...job, status: "running" },
      api: {
        list: async () => {
          throw Error("Must not read");
        },
        save: async (p) => p,
      },
    }),
    /not ready/,
  );
});
test("account changes during project lookup prevent creation and navigation", async () => {
  const input = args();
  let current = true,
    saves = 0;
  await assert.rejects(
    openRecordingProject({
      ...input,
      isCurrent: () => current,
      api: {
        list: async () => {
          current = false;
          return [];
        },
        save: async (p) => {
          saves++;
          return p;
        },
      },
    }),
    /account changed/,
  );
  assert.equal(saves, 0);
});
test("web recording links carry only a bounded script ID and native requires the owner-scoped detail", () => {
  const link = recordingLink(job.id)!;
  assert.equal(link, "lynxr-mobile://record/cloud-script-1");
  assert.equal(recordingScriptId(link), job.id);
  assert.equal(routeAuthLink(link), "/scripts/cloud-script-1");
  for (const raw of [
    "https://foreign.invalid/record/cloud-script-1",
    "lynxr-mobile://record/cloud-script-1?owner=foreign",
    "lynxr-mobile://record/a/b",
    "lynxr-mobile://record/cloud-script-1#access_token=fixture",
    "lynxr-mobile://record/%2e%2e",
  ])
    assert.equal(recordingScriptId(raw), null);
  for (const id of ["../foreign", "a?code=secret", "", null])
    assert.equal(recordingLink(id), null);
});

test("original handoff retains source words and uses a distinct local project identity", async () => {
  const source = {
    script: {
      segments: [[0, 3, "Original fixture words."]] as [
        number,
        number,
        string,
      ][],
    },
    shots: [{ t: 0, visual: "Original frame" }],
  };
  const brand = { ...job, brandId: "brand-1", source };
  const original = originalScript(brand)!;
  assert.equal(original.adaptation, undefined);
  assert.equal(original.brandId, null);
  assert.equal(brand.adaptation?.hook, job.adaptation?.hook);
  assert.equal(
    routeAuthLink(recordingLink(job.id, true)!),
    "/scripts/cloud-script-1?original=1",
  );
  const input = args();
  const result = await openRecordingProject({
    ...input,
    job: original,
    api: { list: async () => [], save: async (p) => p },
  });
  assert.equal(result.script.id, "original:" + job.id);
  assert.ok(
    result.shots.some((s) => s.spoken?.includes("Original fixture words.")),
  );
});

test("a silent original carries visual and on-screen cues into its recording shots", async () => {
  const original = originalScript({
    ...job,
    brandId: "brand-1",
    source: {
      shots: [
        {
          t: 0,
          visual: "Show the product.",
          onscreen_text: "A visual-only cue.",
        },
      ],
    },
  })!;
  const input = args();
  const result = await openRecordingProject({
    ...input,
    job: original,
    api: { list: async () => [], save: async (p) => p },
  });
  assert.equal(result.shots.length, 1);
  assert.equal(result.shots[0]?.spoken, null);
  assert.equal(result.shots[0]?.visual, "Show the product.");
  assert.equal(result.shots[0]?.onScreen, "A visual-only cue.");
  assert.deepEqual(result.shots[0]?.sourceRefs, ["source.shots[0]"]);
});
test("words edited since are the ones they read, until something is filmed", async () => {
  const input = args(),
    old = newProject(owner, job, "Saved", input.id, now),
    newer = { ...job, editedAt: "2026-12-13T12:00:00Z", adaptation: { ...job.adaptation, hook: "Edited words." } };
  const saved: { id: string; create: boolean; text: string }[] = [];
  const open = (existing: typeof old) =>
    openRecordingProject({
      ...input,
      job: newer,
      api: {
        list: async () => [existing],
        save: async (p, create) => {
          saved.push({ id: p.id, create, text: JSON.stringify(p.shots) });
          return p;
        },
      },
    });
  const got = await open(old);
  assert.equal(got.id, old.id);
  assert.equal(got.createdAt, old.createdAt);
  assert.equal(saved.length, 1);
  assert.equal(saved[0]!.create, false);
  assert.match(saved[0]!.text, /Edited words/);
  const filmed = { ...old, takes: [{ id: "t" }] } as unknown as typeof old;
  assert.equal(await open(filmed), filmed);
  assert.equal(saved.length, 1);
});
