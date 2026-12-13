import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { libraryReader } from '../src/library-read';
import { entries, scriptSections } from '../src/contracts';
import { ownedBrands, type Snapshot } from '../src/jobs';

const snapshot: Snapshot = { enabled: true, deletionPending: false, allowance: { used: 0, granted: 5, plan: 'free' },
  jobs: [{ id: 'mobile', status: 'done' }], brands: [{ id: 'b', name: 'Server value', description: 'Current' }] };
const legacy = { adaptations: [{ id: 'web', status: 'done', adaptation: { hook: 'Saved edit' } }] };
test('campaign workspace remounts on owner changes to discard prior account drafts and rows', () => {
  const screen = readFileSync(new URL('../app/(creator)/discover.tsx', import.meta.url), 'utf8');
  assert.match(screen, /return <CampaignWorkspace key=\{owner\} owner=\{owner\}\/>/);
});
test('creator request form remounts on owner changes to discard prior request and shared-link state', () => {
  const screen = readFileSync(new URL('../app/(creator)/create.tsx', import.meta.url), 'utf8');
  assert.match(screen, /return <CreatorRequest key=\{owner\} owner=\{owner\}\/>/);
});
test('brand editor remounts on owner changes to discard another account’s edit draft', () => {
  const screen = readFileSync(new URL('../app/(creator)/brands.tsx', import.meta.url), 'utf8');
  assert.match(screen, /return <BrandWorkspace key=\{owner\} owner=\{owner\}\/>/);
});
test('cloud script editor identity includes owner and script IDs', () => {
  const screen = readFileSync(new URL('../app/(creator)/scripts/[id].tsx', import.meta.url), 'utf8');
  assert.match(screen, /<CloudScriptEditor key=\{session\.user\.id\+job\.id\}/);
});
test('unavailable mobile contract does not hide the owner-scoped desktop library', async () => {
  const read = libraryReader(async () => legacy, async () => { throw new Error('RPC not deployed'); });
  const data = await read();
  assert.deepEqual(entries(data).map(j => j.id), ['web']);
  assert.equal(data.mobileUnavailable, true);
  assert.equal(data.mobile, undefined);
});
test('a failed mobile refresh retains this account’s jobs but disables generation; recovery restores it', async () => {
  let fails = false;
  const read = libraryReader(async () => legacy, async () => { if (fails) throw Error(); return snapshot; });
  await read(); fails = true;
  const stale = await read();
  assert.deepEqual(entries(stale).map(j => j.id), ['web', 'mobile']);
  assert.equal((stale.mobile as Snapshot).enabled, false);
  assert.equal(snapshot.enabled, true);
  const other = await libraryReader(async () => ({}), async () => { throw Error(); })();
  assert.deepEqual(entries(other), []);
  fails = false; assert.equal((await read()).mobileUnavailable, false);
});
test('a failed owner read never falls back to a mobile snapshot', async () => {
  await assert.rejects(libraryReader(async () => { throw Error('Account changed'); }, async () => snapshot), /Account changed/);
});
test('brand read projection agrees with server lookup and does not mutate legacy records', () => {
  const rows = Object.freeze([{ id: 'b', name: 'Legacy value' }, { id: 'a', name: 'Existing', description: 'Kept' }, null, { id: 'bad' }]);
  assert.deepEqual(ownedBrands(rows, snapshot), [snapshot.brands[0], { id: 'a', name: 'Existing', description: 'Kept' }]);
  assert.equal(rows[0]!.name, 'Legacy value');
});
test('silent cards, creator-saved casing and supplied timing remain visible', () => {
  assert.deepEqual(scriptSections({ id: 's', status: 'done', brandId: 'b', adaptation: { delivery: 'silent', hook: 'Keep Case',
    beats: [{ t: '0–3s', show: 'Title', do: 'Lift box' }], cta: 'See Details' } }), [
    { title: 'Opening card', lines: ['Keep Case'] }, { title: 'Beat 1 · 0–3s', lines: ['Do: Lift box', 'On screen: Title'] },
    { title: 'Final card', lines: ['See Details'] },
  ]);
});
