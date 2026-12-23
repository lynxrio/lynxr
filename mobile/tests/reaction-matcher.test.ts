import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestReactionCues, type ReactionAsset } from '../src/studio/reaction-matcher';

const asset = (overrides: Partial<ReactionAsset>): ReactionAsset => ({
  id: 'a1',
  title: 'Shocked',
  mood: 'shock',
  beatRole: 'hook',
  durationMs: 1800,
  width: 480,
  height: 270,
  mimeType: 'image/gif',
  url: 'https://cdn.example.com/shock.gif',
  licenseSource: 'own_original',
  rightsVerified: true,
  ...overrides,
});

test('never proposes unverified/uncleared reaction assets', () => {
  const result = suggestReactionCues(
    [{ startMs: 0, endMs: 2500, text: 'No way this actually happened.' }],
    [asset({ id: 'uncleared', rightsVerified: false })],
  );
  assert.equal(result.length, 0);
});

test('proposes rights-verified reversible cues with bounded durations', () => {
  const result = suggestReactionCues(
    [
      { startMs: 0, endMs: 3000, text: 'No way this plot twist worked.' },
      { startMs: 3500, endMs: 7000, text: 'That rookie error cost me everything.' },
    ],
    [
      asset({ id: 'ok-shock', mood: 'shock', beatRole: 'hook', durationMs: 4000 }),
      asset({ id: 'ok-palm', mood: 'facepalm', beatRole: 'reaction', durationMs: 1500 }),
    ],
  );
  assert.equal(result.length, 2);
  assert.equal(result[0]!.assetId, 'ok-shock');
  assert.equal(result[0]!.endMs - result[0]!.startMs, 2500);
  assert.equal(result[0]!.status, 'proposed');
  assert.equal(result[1]!.assetId, 'ok-palm');
  assert.equal(result[1]!.mood, 'facepalm');
});
