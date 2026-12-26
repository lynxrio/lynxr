import test from 'node:test';
import assert from 'node:assert/strict';
import { captureError, parseSentryDsn, scrubErrorText, startErrorTracking } from '../src/error-tracking';
import { safeEvent } from '../src/analytics/policy';

test('parseSentryDsn accepts valid https DSNs and rejects malformed or http DSNs', () => {
  assert.deepEqual(
    parseSentryDsn('https://abc123def@o12345.ingest.us.sentry.io/67890'),
    { endpoint: 'https://o12345.ingest.us.sentry.io/api/67890/store/', key: 'abc123def' },
  );
  assert.equal(parseSentryDsn('http://abc@o12345.ingest.us.sentry.io/67890'), null);
  assert.equal(parseSentryDsn('not-a-dsn'), null);
  assert.equal(parseSentryDsn(undefined), null);
});

test('scrubErrorText removes emails, JWTs, and secret prefixes', () => {
  const scrubbed = scrubErrorText(
    'Failed for creator@example.com with Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmno and sb_secret_fixture123',
  );
  assert.ok(!scrubbed.includes('creator@example.com'));
  assert.ok(!scrubbed.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(!scrubbed.includes('sb_secret_'));
  assert.ok(scrubbed.includes('[email]'));
  assert.ok(scrubbed.includes('[jwt]'));
  assert.ok(scrubbed.includes('[secret]'));
});

test('startErrorTracking stays off in dev and captures scrubbed events in prod', async () => {
  assert.equal(startErrorTracking('https://abc123@o1.ingest.sentry.io/42', true), false);
  assert.equal(startErrorTracking('https://abc123@o1.ingest.sentry.io/42', false), true);
  let sentUrl = '';
  let sentBody = '';
  const ok = await captureError(new Error('Boom for alice@lynxr.io'), 'error', async (url, init) => {
    sentUrl = String(url);
    sentBody = String(init?.body ?? '');
    return new Response('{}', { status: 200 });
  });
  assert.equal(ok, true);
  assert.equal(sentUrl, 'https://o1.ingest.sentry.io/api/42/store/');
  assert.ok(!sentBody.includes('alice@lynxr.io'));
});

test('analytics policy accepts sign-up and subscription events and rejects invalid methods', () => {
  assert.deepEqual(safeEvent({ event: 'mobile_sign_up_completed', method: 'email_otp' }), {
    event: 'mobile_sign_up_completed',
    method: 'email_otp',
  });
  assert.equal(safeEvent({ event: 'mobile_sign_up_completed', method: 'unknown' }), null);
  assert.deepEqual(safeEvent({ event: 'mobile_subscription_purchased' }), {
    event: 'mobile_subscription_purchased',
  });
  assert.deepEqual(safeEvent({ event: 'mobile_subscription_restored' }), {
    event: 'mobile_subscription_restored',
  });
});
