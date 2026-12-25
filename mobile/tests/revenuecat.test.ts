import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FREEMIUM_POLICY, revenueCatStatus, shouldShowPaywall } from '../src/revenuecat';

test('freemium policy matches 3 free scripts then $29.99/month unlimited', () => {
  assert.equal(FREEMIUM_POLICY.freeScriptLimit, 3);
  assert.equal(FREEMIUM_POLICY.priceDisplay, '$29.99/month');
  assert.equal(shouldShowPaywall({ used: 0, planCode: 'free' }), false);
  assert.equal(shouldShowPaywall({ used: 2, planCode: 'free' }), false);
  assert.equal(shouldShowPaywall({ used: 3, planCode: 'free' }), true);
  assert.equal(shouldShowPaywall({ used: 10, planCode: 'pro' }), false);
  assert.equal(shouldShowPaywall({ used: 10, planCode: 'max' }), false);
});

test('revenueCatStatus fails closed when public iOS key is missing or malformed', () => {
  assert.equal(revenueCatStatus({}).configured, false);
  assert.equal(revenueCatStatus({ EXPO_PUBLIC_REVENUECAT_IOS_KEY: 'invalid_key' }).configured, false);
  const ok = revenueCatStatus({ EXPO_PUBLIC_REVENUECAT_IOS_KEY: 'appl_AbCdEfGhIjKlMnOp' });
  assert.equal(ok.configured, true);
  if (ok.configured) {
    assert.equal(ok.entitlementId, 'unlimited');
    assert.equal(ok.productId, 'lynxr_unlimited_monthly');
  }
});
