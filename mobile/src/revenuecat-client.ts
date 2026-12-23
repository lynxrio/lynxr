import { Platform } from 'react-native';
import { FREEMIUM_POLICY, revenueCatStatus } from './revenuecat';

export type UnlimitedPackage = {
  identifier: string;
  priceString: string;
  productId: string;
  raw: unknown;
};

let configuredFor: string | null = null;

async function sdk() {
  return (await import('react-native-purchases')).default;
}

/**
 * Configure RevenueCat for the active Supabase owner UUID.
 * Strictly fail-closed when EXPO_PUBLIC_REVENUECAT_IOS_KEY is absent or on non-iOS.
 */
export async function configureRevenueCat(ownerId: string): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  const status = revenueCatStatus();
  if (!status.configured) return false;
  const Purchases = await sdk();
  if (configuredFor === null) {
    Purchases.configure({ apiKey: status.apiKey, appUserID: ownerId });
    configuredFor = ownerId;
    return true;
  }
  if (configuredFor !== ownerId) {
    await Purchases.logIn(ownerId);
    configuredFor = ownerId;
  }
  return true;
}

export async function loadUnlimitedPackage(ownerId: string): Promise<UnlimitedPackage | null> {
  const ready = await configureRevenueCat(ownerId);
  if (!ready) return null;
  const Purchases = await sdk();
  const offerings = await Purchases.getOfferings();
  const current = offerings.current;
  if (!current) return null;
  const pkg =
    current.availablePackages.find((p) => p.product.identifier === FREEMIUM_POLICY.productId) ??
    current.monthly ??
    null;
  if (!pkg) return null;
  return {
    identifier: pkg.identifier,
    priceString: pkg.product.priceString || FREEMIUM_POLICY.priceDisplay,
    productId: pkg.product.identifier,
    raw: pkg,
  };
}

export async function purchaseUnlimited(
  ownerId: string,
  pkg: UnlimitedPackage,
): Promise<'purchased' | 'cancelled'> {
  const ready = await configureRevenueCat(ownerId);
  if (!ready) throw new Error('In-app subscriptions are not yet configured for this build.');
  const Purchases = await sdk();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await Purchases.purchasePackage(pkg.raw as any);
    return 'purchased';
  } catch (e: unknown) {
    const err = e as { userCancelled?: boolean; code?: string };
    if (err?.userCancelled) return 'cancelled';
    throw new Error(e instanceof Error ? e.message : 'Purchase could not be completed.');
  }
}

export async function restoreUnlimited(ownerId: string): Promise<void> {
  const ready = await configureRevenueCat(ownerId);
  if (!ready) throw new Error('In-app subscriptions are not yet configured for this build.');
  const Purchases = await sdk();
  await Purchases.restorePurchases();
}
