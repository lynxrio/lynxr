/**
 * Freemium + RevenueCat configuration contract for iOS.
 *
 * Strictly fail-closed: until EXPO_PUBLIC_REVENUECAT_IOS_KEY is configured and
 * `react-native-purchases` is installed/linked, purchase controls remain off and
 * authoritative entitlements continue to come from Supabase RPCs only.
 */
export const FREEMIUM_POLICY = Object.freeze({
  freeScriptLimit: 3,
  entitlementId: 'unlimited',
  productId: 'lynxr_unlimited_monthly',
  priceDisplay: '$29.99/month',
});

export type RevenueCatStatus =
  | { configured: false; reason: string }
  | { configured: true; apiKey: string; entitlementId: string; productId: string };

export function revenueCatStatus(env: Record<string, string | undefined> = process.env): RevenueCatStatus {
  const key = (env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '').trim();
  if (!key || !/^appl_[A-Za-z0-9]{10,}$/.test(key)) {
    return {
      configured: false,
      reason: 'In-app subscriptions are not yet configured for this build.',
    };
  }
  return {
    configured: true,
    apiKey: key,
    entitlementId: FREEMIUM_POLICY.entitlementId,
    productId: FREEMIUM_POLICY.productId,
  };
}

export function shouldShowPaywall(params: { used: number; planCode: string | null | undefined }): boolean {
  if (params.planCode && params.planCode !== 'free') return false;
  return Number.isSafeInteger(params.used) && params.used >= FREEMIUM_POLICY.freeScriptLimit;
}
