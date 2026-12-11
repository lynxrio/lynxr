import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalytics, type Sink } from '../src/analytics/controller';
import { analyticsConfig, allowedRequest, safeEvent, screenName, scrubSDKEvent, type UsageEvent } from '../src/analytics/policy';
import { privateOptions } from '../src/analytics/sdk';

const config = { key: 'phc_example_not_a_real_project', host: 'https://us.i.posthog.com' };
const input = { enabled: '1', ...config, development: false };
const event: UsageEvent = { event: 'mobile_recording_saved' };
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
function harness(options: { configured?: boolean; preferences?: Map<string, string> } = {}) {
  const preferences = options.preferences ?? new Map<string, string>();
  const instances: { events: UsageEvent[]; stopped: boolean }[] = [];
  const storage = { getItem: async (key: string) => preferences.get(key) ?? null,
    setItem: async (key: string, value: string) => { preferences.set(key, value); } };
  const factory = (): Sink => {
    const instance = { events: [] as UsageEvent[], stopped: false }; instances.push(instance);
    return { capture: value => instance.events.push(value), stop: () => { instance.stopped = true; } };
  };
  return { analytics: createAnalytics(options.configured === false ? null : config, storage, factory), preferences, instances, storage, factory };
}

test('analytics defaults off and rejects development/local, personal tokens and unreviewed hosts', () => {
  assert.deepEqual(analyticsConfig(input), config);
  for (const patch of [{ enabled: undefined }, { enabled: '0' }, { key: '' }, { key: 'phx_personal_secret' },
    { development: true }, { localTest: '1' }, { host: 'http://us.i.posthog.com' },
    { host: 'https://us.i.posthog.com/extra' }, { host: 'https://example.invalid' }, { host: '' }]) {
    assert.equal(analyticsConfig({ ...input, ...patch }), null);
  }
  assert.equal(analyticsConfig({ ...input, host: 'https://eu.i.posthog.com' })?.host, 'https://eu.i.posthog.com');
});
test('unconfigured builds never read consent or construct SDK, even if consent was saved', async () => {
  const h = harness({ configured: false });
  h.storage.getItem = async () => { assert.fail('must not read preferences'); };
  await h.analytics.setOwner('A'); await h.analytics.setConsent(true); h.analytics.capture('A', event);
  assert.equal(h.instances.length, 0); assert.equal(h.analytics.getState().enabled, false);
});
test('no SDK before opt-in; consent persists per account without sending owner identity', async () => {
  const h = harness(); await h.analytics.setOwner('A'); h.analytics.capture('A', event);
  assert.equal(h.instances.length, 0);
  await h.analytics.setConsent(true); h.analytics.capture('A', event);
  assert.deepEqual(h.instances[0].events, [event]);
  await h.analytics.setOwner('B'); assert.equal(h.instances[0].stopped, true);
  h.analytics.capture('A', event); h.analytics.capture('B', event);
  assert.equal(h.instances.length, 1); // B has not opted in.
  await h.analytics.setConsent(true); h.analytics.capture('A', event); h.analytics.capture('B', event);
  assert.deepEqual(h.instances[1].events, [event]);
  await h.analytics.setOwner(null); assert.equal(h.instances[1].stopped, true);
  h.analytics.capture('B', event); assert.equal(h.instances[1].events.length, 1);
  await h.analytics.setOwner('A'); assert.equal(h.instances.length, 3);
  assert.equal(h.analytics.getState().enabled, true);
  const relaunched = createAnalytics(config, h.storage, h.factory);
  await relaunched.setOwner('A'); assert.equal(relaunched.getState().enabled, true);
});
test('opt-out stops synchronously and drops later callbacks before preference writes settle', async () => {
  const h = harness(); await h.analytics.setOwner('A'); await h.analytics.setConsent(true);
  let finish!: () => void;
  h.storage.setItem = () => new Promise(resolve => { finish = resolve; });
  const revoke = h.analytics.setConsent(false);
  assert.equal(h.instances[0].stopped, true); h.analytics.capture('A', event);
  assert.equal(h.instances[0].events.length, 0); await tick(); finish(); await revoke;
  assert.equal(h.analytics.getState().enabled, false);
});
test('a delayed old-account preference cannot enable analytics for another account', async () => {
  const h = harness(); let finish!: (value: string) => void;
  h.storage.getItem = () => new Promise(resolve => { finish = resolve; });
  const first = h.analytics.setOwner('A'); await tick();
  h.storage.getItem = async () => null;
  await h.analytics.setOwner('B'); finish('yes'); await first;
  assert.equal(h.instances.length, 0); assert.equal(h.analytics.getState().enabled, false);
});
test('latest consent wins even when opt-in storage is delayed; account reload waits for pending revocation', async () => {
  const h = harness(); await h.analytics.setOwner('A');
  const original = h.storage.setItem; let finish!: () => void;
  h.storage.setItem = async (key, value) => { if (value === 'yes') await new Promise<void>(resolve => { finish = resolve; }); await original(key, value); };
  const enable = h.analytics.setConsent(true); await tick();
  const disable = h.analytics.setConsent(false);
  const logout = h.analytics.setOwner(null); const reload = h.analytics.setOwner('A');
  finish(); await Promise.all([enable, disable, logout, reload]);
  assert.equal(h.analytics.getState().enabled, false); assert.equal(h.instances.length, 0);
  assert.equal(h.preferences.get('lynxr.analytics-consent.v1:A'), 'no');
});
test('unreadable or unwritable preferences fail closed; SDK failures never interrupt app work', async () => {
  const h = harness(); h.storage.getItem = async () => { throw new Error('private device detail'); };
  await h.analytics.setOwner('A'); assert.equal(h.analytics.getState().enabled, false);
  assert.doesNotMatch(h.analytics.getState().error!, /private device/);
  h.storage.setItem = async () => { throw new Error('private storage detail'); };
  await h.analytics.setConsent(true); assert.equal(h.instances.length, 0);
  const broken = createAnalytics(config, { getItem: async () => 'yes', setItem: async () => {} }, () => { throw new Error('internal'); });
  await broken.setOwner('A'); assert.equal(broken.getState().enabled, false); broken.capture('A', event);
  const throwing = createAnalytics(config, { getItem: async () => 'yes', setItem: async () => {} }, () => ({ capture: () => { throw new Error('internal'); }, stop: () => { throw new Error('internal'); } }));
  await throwing.setOwner('A'); assert.doesNotThrow(() => throwing.capture('A', event)); await throwing.setOwner(null);
});
test('manual events accept only fixed enums and strip all arbitrary content', () => {
  assert.deepEqual(safeEvent({ ...event, email: 'private@example.invalid', caption: 'secret', file: '/private/video.mp4' }), event);
  assert.deepEqual(safeEvent({ event: 'mobile_handoff_result', destination: 'tiktok', method: 'photos', outcome: 'cancelled', error: 'secret' }),
    { event: 'mobile_handoff_result', destination: 'tiktok', method: 'photos', outcome: 'cancelled' });
  for (const raw of [null, '$autocapture', { event: '$screen' }, { event: 'mobile_screen_viewed', screen: '/studio/private-id' },
    { event: 'mobile_handoff_result', destination: 'instagram', method: 'system_share', outcome: 'published' },
    { event: 'mobile_generation_acknowledged', kind: 'private brand name' }, { event: 'mobile_studio_stage_viewed', stage: 'private title' }]) {
    assert.equal(safeEvent(raw), null);
  }
});
test('route mapping uses route templates, never source URLs, IDs or query parameters', () => {
  assert.equal(screenName(['(creator)', 'scripts', '[id]']), 'script');
  assert.equal(screenName(['(creator)', 'studio', '[project]']), 'studio');
  assert.equal(screenName(['(creator)', 'settings']), 'settings');
  for (const segments of [['sign-in'], ['(creator)', 'studio', 'private-project-id'], ['https://example.invalid']]) assert.equal(screenName(segments), null);
});
test('SDK scrubber removes automatic metadata, person traits and arbitrary options', () => {
  const id = '11000000-0000-4000-8000-000000000001';
  const clean = scrubSDKEvent({ event: 'mobile_screen_viewed', properties: { screen: 'script', distinct_id: id, $session_id: id,
    token: 'wrong', email: 'private@example.invalid', $set: { email: 'private' }, $current_url: 'private', $device_name: 'private',
    $process_person_profile: true, $geoip_disable: false } });
  assert.deepEqual(clean, { event: 'mobile_screen_viewed', properties: { screen: 'script',
    $session_id: id, $geoip_disable: true }, options: { process_person_profile: false } });
  assert.equal(scrubSDKEvent({ event: '$identify', properties: { distinct_id: id } }), null);
  assert.deepEqual(scrubSDKEvent({ event: 'mobile_recording_saved', properties: { distinct_id: 'creator-id' } })?.properties, { $geoip_disable: true });
});
test('transport permits only active, consented analytics POST to the configured region', () => {
  const url = `${config.host}/i/v1/analytics/events`;
  assert.equal(allowedRequest(config, true, url, 'POST'), true);
  assert.equal(allowedRequest(config, false, url, 'POST'), false);
  for (const [target, method] of [[url, 'GET'], [url + '?private=x', 'POST'], [url + '#private', 'POST'],
    [config.host + '/flags/', 'POST'], [config.host + '/i/v1/ai/events', 'POST'], [config.host + '/s/', 'POST'],
    ['https://eu.i.posthog.com/i/v1/analytics/events', 'POST'], ['https://us.i.posthog.com.evil.invalid/i/v1/analytics/events', 'POST'],
    ['https://user@us.i.posthog.com/i/v1/analytics/events', 'POST']]) assert.equal(allowedRequest(config, true, target, method), false);
});
test('SDK configuration disables lifecycle/content capture, disk queues, profiles, replay and remote flags', () => {
  assert.equal(privateOptions.persistence, 'memory'); assert.equal(privateOptions.captureAppLifecycleEvents, false);
  assert.equal(privateOptions.enableSessionReplay, false); assert.equal(privateOptions.personProfiles, 'never');
  assert.equal(privateOptions.setDefaultPersonProperties, false); assert.deepEqual(privateOptions.customAppProperties, {});
  assert.equal(privateOptions.disableSurveys, true); assert.equal(privateOptions.disableRemoteFeatureFlags, true);
  assert.equal(privateOptions.disableGeoip, true); assert.equal(privateOptions.errorTracking?.autocapture, false);
});
