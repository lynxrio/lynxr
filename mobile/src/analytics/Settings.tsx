import { useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { analytics } from './index';
import { ErrorText, styles, Text, ToggleRow } from '../ui';

export function AnalyticsSettings() {
  const state = useSyncExternalStore(analytics.subscribe, analytics.getState, analytics.getState);
  const [pending, setPending] = useState(false);
  async function toggle(value: boolean) {
    setPending(true);
    try { await analytics.setConsent(value); } finally { setPending(false); }
  }
  const disabled = !state.configured || !state.ready || pending;
  return <View style={{ gap: 6 }}>
    <ToggleRow label="Share usage analytics" detail="Basic stats that help us make lynxr better. Your scripts, captions, links and recordings aren’t sent. Turn it off any time."
      value={state.enabled} disabled={disabled} onValueChange={value => void toggle(value)} />
    {!state.configured && <Text style={styles.dim}>This isn’t on in this version yet.</Text>}
    <ErrorText message={state.error} />
  </View>;
}
