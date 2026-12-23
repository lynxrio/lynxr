import { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useRouter } from 'expo-router';
import { allowanceState } from '../../../shared/product';
import { useSession } from '../../src/auth';
import { brand } from '../../src/branding';
import { productApi } from '../../src/product-api';
import { productFlags } from '../../src/product-features';
import { client } from '../../src/native-client';
import { FREEMIUM_POLICY, revenueCatStatus, shouldShowPaywall } from '../../src/revenuecat';
import {
  loadUnlimitedPackage,
  purchaseUnlimited,
  restoreUnlimited,
  type UnlimitedPackage,
} from '../../src/revenuecat-client';
import { Back, Button, ErrorText, LoadingCard, Screen, styles, Text } from '../../src/ui';

export default function Plan() {
  const owner = useSession()!.user.id;
  const router = useRouter();
  const api = useMemo(() => productApi(client!, owner), [owner]);
  const rcStatus = revenueCatStatus();

  const [data, setData] = useState<Awaited<ReturnType<typeof api.entitlements>> | null>(null);
  const [pkg, setPkg] = useState<UnlimitedPackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);
    if (!productFlags.BILLING_LIVE) {
      setLoading(false);
      setError('Plan information is temporarily unavailable.');
      return;
    }
    void Promise.all([
      api.entitlements(),
      rcStatus.configured ? loadUnlimitedPackage(owner).catch(() => null) : Promise.resolve(null),
    ])
      .then(([d, p]) => {
        if (active) {
          setData(d);
          setPkg(p);
        }
      })
      .catch(() => {
        if (active) {
          setError('Couldn’t load your plan. Your saved scripts and local recordings remain available.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, owner, attempt, rcStatus.configured]);

  const allowance = data?.allowance;
  const state = allowance ? allowanceState(allowance) : null;
  const planCode = data?.plan.plan_code ?? allowance?.plan ?? 'free';
  const label = data ? (data.plan.plans[planCode]?.label ?? planCode) : '';
  const showUpgrade = allowance ? shouldShowPaywall({ used: allowance.used, planCode }) || planCode === 'free' : false;
  const priceLabel = pkg?.priceString ?? FREEMIUM_POLICY.priceDisplay;

  async function subscribe() {
    if (!pkg || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const outcome = await purchaseUnlimited(owner, pkg);
      if (outcome === 'cancelled') {
        setNotice('Purchase cancelled. Your account and scripts remain unchanged.');
      } else {
        setNotice('Purchase confirmed. Refreshing your server allowance…');
        setAttempt((n) => n + 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Purchase could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await restoreUnlimited(owner);
      setNotice('Purchases restored. Refreshing your server allowance…');
      setAttempt((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t restore purchases.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Back onPress={() => router.replace('/settings')} />
      <Text accessibilityRole="header" style={styles.h1}>Plan and usage</Text>
      <ErrorText message={error} />
      {notice && <Text style={styles.body}>{notice}</Text>}
      {loading && <LoadingCard label="Loading your server-reported plan…" />}
      {!loading && !data && !error && <Text style={styles.dim}>No plan information is available.</Text>}

      {data && allowance && (
        <View style={styles.card}>
          <Text style={styles.h2}>{label}</Text>
          {data.plan.features.includes('complimentary_pro') && allowance.plan === 'pro' && (
            <Text style={styles.body}>Complimentary access · no payment or automatic renewal</Text>
          )}
          <Text style={styles.body}>Subscription status: {data.plan.status}</Text>
          <Text style={styles.body}>
            {allowance.used} / {allowance.granted} scripts
            {allowance.period_days ? ' in the rolling ' + allowance.period_days + ' days' : ' in your allowance'}
          </Text>
          {allowance.daily_max > 0 && (
            <Text style={styles.body}>{allowance.used_24h} / {allowance.daily_max} in the last 24 hours</Text>
          )}
          <Text style={styles.dim}>
            {state?.blocked
              ? 'New scripts are currently limited by your server allowance.'
              : 'Allowance is available. Generation also requires the configured generation service.'}
          </Text>
          {allowance.next_room_at && (
            <Text style={styles.dim}>Next room: {new Date(allowance.next_room_at).toLocaleString()}</Text>
          )}
          <Text style={styles.dim}>Existing scripts and this device’s recordings remain accessible when a limit is reached.</Text>
          <Text style={styles.kicker}>Granted features</Text>
          {data.plan.features.length
            ? data.plan.features.map((feature) => (
                <Text key={feature} style={styles.body}>{feature.replaceAll('_', ' ')}</Text>
              ))
            : <Text style={styles.dim}>No additional feature grants.</Text>}
        </View>
      )}

      {data && showUpgrade && (
        <View style={styles.card}>
          <Text style={styles.h2}>Lynxr Unlimited · {priceLabel}</Text>
          <Text style={styles.body}>
            Start with {FREEMIUM_POLICY.freeScriptLimit} free scripts, then unlock unlimited script creation with a monthly auto-renewing subscription.
          </Text>
          {rcStatus.configured && pkg ? (
            <>
              <Button
                label={busy ? 'Processing…' : `Subscribe · ${priceLabel}`}
                busy={busy}
                disabled={busy || loading}
                onPress={() => void subscribe()}
              />
              <Button
                secondary
                label="Restore purchases"
                disabled={busy || loading}
                onPress={() => void restore()}
              />
            </>
          ) : (
            <Text style={styles.dim}>
              {rcStatus.configured
                ? 'Subscription product is not yet active in this storefront.'
                : rcStatus.reason}
            </Text>
          )}
          <Text style={styles.dim}>
            Payment is charged to your Apple ID at confirmation. Subscription renews automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel anytime in iOS Settings → Subscriptions.
          </Text>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Button secondary compact label="Terms" onPress={() => void Linking.openURL('https://lynxr.io/terms/')} />
            <Button secondary compact label="Privacy" onPress={() => void Linking.openURL(brand.privacy)} />
          </View>
        </View>
      )}

      <Button secondary label="Refresh plan" disabled={loading || busy} onPress={() => setAttempt((n) => n + 1)} />
    </Screen>
  );
}
