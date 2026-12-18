import { useState, useSyncExternalStore } from 'react';
import { Switch, View } from 'react-native';
import { analytics } from './index';
import { color, ErrorText, styles, Text } from '../ui';

export function AnalyticsSettings() {
  const state = useSyncExternalStore(analytics.subscribe, analytics.getState, analytics.getState);
  const [pending, setPending] = useState(false);
  async function toggle(value: boolean) {
    setPending(true);
    try { await analytics.setConsent(value); } finally { setPending(false); }
  }
  const disabled = !state.configured || !state.ready || pending;
  return <View style={styles.card}>
    <View style={styles.bar}>
      <Text accessibilityRole="header" style={styles.h2}>Usage analytics</Text>
      <Switch accessibilityLabel="Share usage analytics" value={state.enabled}
        accessibilityState={{ disabled, checked: state.enabled }}
        trackColor={{ true: color.fill }} disabled={disabled}
        onValueChange={value => void toggle(value)} />
    </View>
    <Text style={styles.dim}>Share basic usage statistics to improve Lynxr. Scripts, captions, links and recordings aren’t sent to analytics. You can turn this off at any time.</Text>
    {!state.configured && <Text style={styles.dim}>Usage analytics isn’t available in this build yet.</Text>}
    <ErrorText message={state.error} />
  </View>;
}
