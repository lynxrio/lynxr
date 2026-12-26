import { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useRouter } from 'expo-router';
import { openPage } from '../../src/redesign/pages';
import { analytics } from '../../src/analytics';
import { allowanceState } from '../../../shared/product';
import { useSession } from '../../src/auth';
import { brand } from '../../src/branding';
import { productApi } from '../../src/product-api';
import { productFlags } from '../../src/product-features';
import { client } from '../../src/native-client';
import { phone } from '../../src/phone';
import { holdMessage, holdOf } from '../../src/phone-check';
import { FREEMIUM_POLICY, revenueCatStatus, shouldShowPaywall } from '../../src/revenuecat';
import {
  loadUnlimitedPackage,
  purchaseUnlimited,
  restoreUnlimited,
  type UnlimitedPackage,
} from '../../src/revenuecat-client';
import { Back, Button, ErrorText, LoadingCard, Progress, Screen, styles, Text } from '../../src/ui';
import { More } from '../../src/redesign/ui';

export default function Plan() {
  const owner = useSession()!.user.id;
  const router = useRouter();
  const api = useMemo(() => productApi(client!, owner), [owner]);
  const rcStatus = revenueCatStatus();

  const [data, setData] = useState<Awaited<ReturnType<typeof api.entitlements>> | null>(null);
  const [pkg, setPkg] = useState<UnlimitedPackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setChecking(false);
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
          // The page is already up. This only changes what it says about the free scripts.
          if (holdOf(d.allowance) === 'phone_unchecked') {
            setChecking(true);
            void phone.check(owner, true)
              .then(async (done) => { const next = done ? await api.entitlements() : null; if (active && next) setData(next); })
              .catch(() => {})
              .finally(() => { if (active) setChecking(false); });
          }
        }
      })
      .catch(() => {
        if (active) {
          setError('We couldn’t load your plan. Pull down to try again. Your scripts and videos are still here.');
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
  const state = allowance ? allowanceState(allowance) : null, hold = holdOf(allowance);
  const planCode = data?.plan.plan_code ?? allowance?.plan ?? 'free';
  const label = data ? (data.plan.plans[planCode]?.label ?? planCode) : '';
  const showUpgrade = hold === 'paused' ? false : allowance ? shouldShowPaywall({ used: allowance.used, planCode }) || planCode === 'free' : false;
  const priceLabel = pkg?.priceString ?? FREEMIUM_POLICY.priceDisplay;

  async function subscribe() {
    if (!pkg || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const outcome = await purchaseUnlimited(owner, pkg);
      if (outcome === 'cancelled') {
        setNotice('Cancelled. Your scripts and plan didn’t change.');
      } else {
        analytics.capture(owner, { event: 'mobile_subscription_purchased' });
        setNotice('Got it — updating your plan…');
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
      analytics.capture(owner, { event: 'mobile_subscription_restored' });
      setNotice('Restored — updating your plan…');
      setAttempt((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t restore purchases.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      onRefresh={() => setAttempt((n) => n + 1)}
      refreshing={loading && attempt > 0}
      header={
        <View style={{ paddingHorizontal: 22, minHeight: 52, justifyContent: 'center' }}>
          <Back label="Back to profile" onPress={() => openPage(router, 'profile')} />
        </View>
      }
    >
      <Text accessibilityRole="header" style={styles.h1}>Your plan</Text>
      <ErrorText message={error} />
      {notice && <Text style={styles.body}>{notice}</Text>}
      {loading && <LoadingCard label="Getting your plan…" />}
      {!loading && !data && !error && <Text style={styles.dim}>No plan information is available.</Text>}

      {data && allowance && (
        <>
          <View style={{ gap: 14 }}>
            <View>
              <Text style={{ fontSize: 64, lineHeight: 72, fontWeight: '700', letterSpacing: -2, fontVariant: ['tabular-nums'] }}>
                {Math.max(0, allowance.granted - allowance.used)}
              </Text>
              <Text style={styles.body}>
                scripts left{allowance.period_days && !hold ? `, counted over ${allowance.period_days} days` : ''}
              </Text>
            </View>
            {!hold && <>
              <Progress value={allowance.used} total={allowance.granted} label={`${allowance.used} of ${allowance.granted} scripts used`} />
              <Text style={styles.dim}>
                {allowance.used} of {allowance.granted} used
                {allowance.daily_max > 0 ? ` · ${allowance.used_24h} of ${allowance.daily_max} in the last 24 hours` : ''}
              </Text>
            </>}
            {hold && <Text accessibilityLiveRegion="polite" style={styles.body}>{checking ? 'Checking this phone…' : holdMessage[hold]}</Text>}
            {state?.blocked && !hold && (
              <Text style={styles.body}>You can’t start a new script right now. Everything you’ve made is still here.</Text>
            )}
            {allowance.next_room_at && (
              <Text style={styles.dim}>Next one opens {new Date(allowance.next_room_at).toLocaleString()}</Text>
            )}
          </View>
          <View style={{ gap: 2 }}>
            <Text style={styles.h2}>{label}</Text>
            {data.plan.status !== 'none' && (
              <Text style={styles.dim}>{data.plan.status.replaceAll('_', ' ')}</Text>
            )}
            {data.plan.features.includes('complimentary_pro') && allowance.plan === 'pro' && (
              <Text style={styles.dim}>On us. No payment, and it doesn’t renew by itself.</Text>
            )}
          </View>
          <More label="What’s included">
            {data.plan.features.length ? (
              <View style={{ gap: 6 }}>
                {data.plan.features.map((feature) => (
                  <Text key={feature} style={styles.body}>{feature.replaceAll('_', ' ')}</Text>
                ))}
              </View>
            ) : (
              <Text style={styles.dim}>Nothing extra on this plan.</Text>
            )}
          </More>
        </>
      )}

      {data && showUpgrade && (
        <View style={styles.card}>
          <Text style={styles.h2}>Lynxr Unlimited · {priceLabel}</Text>
          <Text style={styles.body}>
            {hold ? 'Unlock' : `Start with ${FREEMIUM_POLICY.freeScriptLimit} free scripts, then unlock`} unlimited scripts with a monthly subscription.
          </Text>
          {rcStatus.configured && pkg ? (
            <>
              <Button
                label={busy ? 'Working…' : `Go unlimited · ${priceLabel}`}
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
                ? 'This subscription isn’t active in your storefront yet.'
                : rcStatus.reason}
            </Text>
          )}
          <Text style={styles.dim}>
            Charged to your Apple ID at confirmation. Renews automatically unless cancelled at least 24 hours before the period ends. Manage or cancel anytime in iOS Settings → Subscriptions.
          </Text>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Button secondary compact label="Terms" onPress={() => void Linking.openURL('https://lynxr.io/terms/')} />
            <Button secondary compact label="Privacy" onPress={() => void Linking.openURL(brand.privacy)} />
          </View>
        </View>
      )}
    </Screen>
  );
}
