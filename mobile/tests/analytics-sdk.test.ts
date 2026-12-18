import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { postHogSink } from '../src/analytics/sdk';

test('installed PostHog SDK sends only scrubbed manual events and closes transport on stop (mocked RN/fetch)', async () => {
  const require = createRequire(import.meta.url);
  const Module = require('node:module');
  const load = Module._load;
  const oldFetch = globalThis.fetch;
  const calls: { url: string; options: RequestInit }[] = [];
  const rn = { Platform: { OS: 'ios', Version: '27.2', constants: { reactNativeVersion: { major: 0, minor: 88, patch: 1 } } },
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    Dimensions: { get: () => ({ width: 390, height: 844 }) }, Linking: { getInitialURL: async () => 'https://private.invalid/secret' },
    NativeModules: {}, TurboModuleRegistry: { get: () => null }, StyleSheet: { create: (value: unknown) => value } };
  Module._load = function (id: string, ...args: unknown[]) {
    if (id === 'react-native') return rn;
    if (id === '@react-native-async-storage/async-storage') return { default: { getItem: async () => null, setItem: async () => {} } };
    if (id.startsWith('expo-')) throw new Error('optional native dependency unavailable in Node');
    return load.call(this, id, ...args);
  };
  // No external request can escape this process-local fake transport.
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options: options ?? {} });
    return new Response('{}', { status: 200 });
  };
  let sink: ReturnType<typeof postHogSink> | undefined;
  try {
    sink = postHogSink({ key: 'phc_example_not_a_real_project', host: 'https://us.i.posthog.com' });
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(calls.length, 0, 'remote config/lifecycle/replay requests must never reach fetch');
    sink.capture({ event: 'mobile_recording_saved' });
    for (let attempt = 0; attempt < 100 && calls.length === 0; attempt++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(calls.length > 0, 'manual event must reach fake ingestion');
    for (const call of calls) {
      assert.equal(call.url, 'https://us.i.posthog.com/i/v1/analytics/events');
      assert.equal(call.options.credentials, 'omit'); assert.equal(call.options.redirect, 'error');
      const body = String(call.options.body);
      const batch = JSON.parse(body).batch;
      assert.equal(batch.length, 1);
      assert.deepEqual(batch[0].properties, { $geoip_disable: true });
      assert.deepEqual(batch[0].options, { process_person_profile: false });
      assert.match(batch[0].distinct_id, /^[0-9a-f-]{36}$/i);
      assert.doesNotMatch(body, /private|device_name|current_url|Application Opened|\$set|creator/i);
      assert.match(body, /mobile_recording_saved/);
      assert.match(body, /process_person_profile/);
    }
    const count = calls.length; sink.stop(); sink.capture({ event: 'mobile_export_completed' });
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(calls.length, count, 'shutdown and late capture must not send');
    const priorID = JSON.parse(String(calls[0].options.body)).batch[0].distinct_id;
    let nextID: string | undefined;
    let pending: AbortSignal | undefined;
    globalThis.fetch = async (_url, options) => {
      nextID = JSON.parse(String(options?.body)).batch[0].distinct_id;
      pending = options?.signal ?? undefined;
      return new Promise((_resolve, reject) => pending?.addEventListener('abort', () => reject(new Error('aborted mocked request')), { once: true }));
    };
    sink = postHogSink({ key: 'phc_example_not_a_real_project', host: 'https://us.i.posthog.com' });
    sink.capture({ event: 'mobile_export_completed' });
    for (let attempt = 0; attempt < 100 && !pending; attempt++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(pending, 'fake in-flight request must start');
    assert.notEqual(nextID, priorID, 'new consent/account sink receives a fresh anonymous identity');
    sink.stop(); assert.equal(pending.aborted, true, 'revocation aborts in-flight transport synchronously');
  } finally {
    sink?.stop(); Module._load = load; globalThis.fetch = oldFetch;
  }
});
