import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySoundFreshness, rankSoundTrends, type SoundObservation } from '../src/studio/sound-trends';

const NOW = '2026-12-24T12:00:00Z';

test('freshness windows enforce exact 24h, 48h, and 72h UTC cutoffs using publishedAt', () => {
  assert.equal(classifySoundFreshness('2026-12-23T12:00:00Z', NOW).bucket, '0_24h');
  assert.equal(classifySoundFreshness('2026-12-23T11:59:59Z', NOW).bucket, '24_48h');
  assert.equal(classifySoundFreshness('2026-12-22T12:00:00Z', NOW).bucket, '24_48h');
  assert.equal(classifySoundFreshness('2026-12-22T11:59:59Z', NOW).bucket, '48_72h');
  assert.equal(classifySoundFreshness('2026-12-21T12:00:00Z', NOW).bucket, '48_72h');
  assert.equal(classifySoundFreshness('2026-12-21T11:59:59Z', NOW).bucket, 'historical_baseline');
});

test('single-point observations never produce velocity or rising state', () => {
  const obs: SoundObservation[] = [{
    platform: 'instagram',
    audioId: 'ig_audio_1',
    audioTitle: 'Original Sound',
    publishedAt: '2026-12-24T06:00:00Z',
    observedAt: '2026-12-24T11:00:00Z',
    videoCount: 500,
    playCount: 90000,
    sourceKind: 'authorized_creator',
    provenanceRef: 'obs:1',
  }];
  const [item] = rankSoundTrends(obs, NOW);
  assert.equal(item!.state, 'insufficient_observations');
  assert.equal(item!.videoVelocityPerHour, null);
  assert.equal(item!.playVelocityPerHour, null);
});

test('repeated observations compute honest velocity and keep missing metrics null', () => {
  const obs: SoundObservation[] = [
    {
      platform: 'tiktok',
      audioId: 'tt_1',
      audioTitle: 'Viral Beat',
      publishedAt: '2026-12-24T00:00:00Z',
      observedAt: '2026-12-24T06:00:00Z',
      videoCount: 100,
      playCount: null,
      sourceKind: 'official_api',
      provenanceRef: 'tt:obs:1',
    },
    {
      platform: 'tiktok',
      audioId: 'tt_1',
      audioTitle: 'Viral Beat',
      publishedAt: '2026-12-24T00:00:00Z',
      observedAt: '2026-12-24T10:00:00Z',
      videoCount: 220,
      playCount: null,
      sourceKind: 'official_api',
      provenanceRef: 'tt:obs:2',
    },
  ];
  const [item] = rankSoundTrends(obs, NOW, 'tiktok');
  assert.equal(item!.freshness, '0_24h');
  assert.equal(item!.state, 'rising');
  assert.equal(item!.videoVelocityPerHour, 30); // (220 - 100) / 4h
  assert.equal(item!.playVelocityPerHour, null);
  assert.deepEqual(item!.provenanceRefs, ['tt:obs:1', 'tt:obs:2']);
});

test('newly ingested old audio stays historical_only and never outranks fresh rising audio', () => {
  const obs: SoundObservation[] = [
    {
      platform: 'instagram',
      audioId: 'old_audio',
      publishedAt: '2026-12-10T00:00:00Z',
      observedAt: '2026-12-24T08:00:00Z',
      videoCount: 1000,
      playCount: 500000,
      sourceKind: 'licensed_dataset',
      provenanceRef: 'hist:1',
    },
    {
      platform: 'instagram',
      audioId: 'old_audio',
      publishedAt: '2026-12-10T00:00:00Z',
      observedAt: '2026-12-24T12:00:00Z',
      videoCount: 2000,
      playCount: 900000,
      sourceKind: 'licensed_dataset',
      provenanceRef: 'hist:2',
    },
    {
      platform: 'instagram',
      audioId: 'fresh_audio',
      publishedAt: '2026-12-24T04:00:00Z',
      observedAt: '2026-12-24T08:00:00Z',
      videoCount: 10,
      playCount: 1200,
      sourceKind: 'authorized_creator',
      provenanceRef: 'fresh:1',
    },
    {
      platform: 'instagram',
      audioId: 'fresh_audio',
      publishedAt: '2026-12-24T04:00:00Z',
      observedAt: '2026-12-24T12:00:00Z',
      videoCount: 30,
      playCount: 4000,
      sourceKind: 'authorized_creator',
      provenanceRef: 'fresh:2',
    },
  ];
  const ranked = rankSoundTrends(obs, NOW, 'instagram');
  assert.equal(ranked[0]!.audioId, 'fresh_audio');
  assert.equal(ranked[0]!.state, 'rising');
  assert.equal(ranked[1]!.audioId, 'old_audio');
  assert.equal(ranked[1]!.state, 'historical_only');
});
