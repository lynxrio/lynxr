import test from 'node:test';
import assert from 'node:assert/strict';
import { exportEligibility, handoffSession, outcomeText, publishingGate, destinations } from '../src/publishing';
import type { Project } from '../src/studio/model';

const owner = '11000000-0000-4000-8000-000000000001';
const id = '22000000-0000-4000-8000-000000000001';
const video = { id, file: `exports/${id}.mp4`, status: 'done' as const, recipeRevision: 1, duration: 4, width: 1080, height: 1920 };
const project = { ownerId: owner, exports: [video] } as Project;
test('only the current owner can hand off a completed project export', () => {
  assert.equal(exportEligibility(project, owner, id), video);
  assert.throws(() => exportEligibility(project, 'other-owner', id), /another account/);
  assert.throws(() => exportEligibility(project, owner, 'not-an-export'), /completed/);
});
test('reject incomplete, missing and invalid media metadata or escaped paths', () => {
  for (const patch of [{ status: 'running' }, { file: '../other.mp4' }, { file: `media/${id}.mp4` },
    { duration: null }, { duration: NaN }, { duration: 0 }, { width: -1 }, { height: undefined }]) {
    assert.throws(() => exportEligibility({ ...project, exports: [{ ...video, ...patch }] } as Project, owner, id));
  }
});
test('share and save actions cannot run twice while completion is pending', async () => {
  let finish!: (value: string) => void;
  let calls = 0;
  const run = handoffSession(() => owner, owner);
  const first = run(() => { calls++; return new Promise(resolve => { finish = resolve; }); });
  await assert.rejects(run(async () => { calls++; return 'shared'; }), /Finish/);
  finish('shared'); assert.equal(await first, 'shared'); assert.equal(calls, 1);
});
test('account change prevents any OS operation and invalidates a pending outcome', async () => {
  let current: string | null = null;
  const run = handoffSession(() => current, owner);
  let calls = 0;
  await assert.rejects(run(async () => { calls++; return 'saved'; }), /account changed/);
  assert.equal(calls, 0);
  current = owner;
  await assert.rejects(run(async () => { current = null; return 'shared'; }), /account changed/);
});
test('cancel is a distinct result; an explicitly requested retry can succeed', async () => {
  const run = handoffSession(() => owner, owner);
  assert.equal(await run(async () => 'cancelled'), 'cancelled');
  assert.equal(await run(async () => 'saved'), 'saved');
});
test('permission denial or receiving-app failure retains retry ability without auto-retrying', async () => {
  const run = handoffSession(() => owner, owner); let calls = 0;
  await assert.rejects(run(async () => { calls++; throw new Error('Photos access denied'); }), /denied/);
  assert.equal(calls, 1);
  assert.equal(await run(async () => 'saved'), 'saved');
});
test('unverifiable responses cannot become a published, uploaded or submitted outcome', async () => {
  const run = handoffSession(() => owner, owner);
  for (const result of [undefined, 'published', 'uploaded_for_completion', 'submitted', 'unknown']) {
    await assert.rejects(run(async () => result), /could not be confirmed/);
  }
  assert.match(outcomeText.shared, /Publication has not been confirmed/);
  assert.match(outcomeText.cancelled, /cancelled/);
});
test('every destination remains fail-closed for official OAuth and API publishing', () => {
  for (const destination of destinations) assert.equal(publishingGate(destination.id).enabled, false);
});

test('Instagram and TikTok expose supported web/app fallbacks with no private schemes', () => {
  assert.deepEqual(destinations.filter(d => d.openURL).map(d => d.id), ['instagram', 'tiktok']);
  for (const destination of destinations) {
    if (!destination.openURL) continue;
    const url = new URL(destination.openURL);
    assert.equal(url.protocol, 'https:');
    assert.ok(['www.instagram.com', 'www.tiktok.com'].includes(url.hostname));
    assert.equal(url.search, ''); assert.equal(url.username, ''); assert.equal(url.password, '');
    assert.equal(publishingGate(destination.id).enabled, false);
  }
});
