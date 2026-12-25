import { useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { analytics } from './index';
import { ErrorText, ToggleRow } from '../ui';

export function AnalyticsSettings() {
  const state = useSyncExternalStore(analytics.subscribe, analytics.getState, analytics.getState);
  const [pending, setPending] = useState(false);
  async function toggle(value: boolean) {
    setPending(true);
    try { await analytics.setConsent(value); } finally { setPending(false); }
  }
  // Not set up in this build: nothing is collected, so there is nothing to switch.
  if (!state.configured) return null;
  const disabled = !state.ready || pending;
  return <View style={{ gap: 6 }}>
    <ToggleRow label="Share usage analytics" detail="Basic stats that help us make lynxr better. Your scripts, captions, links and recordings aren’t sent. Turn it off any time."
      value={state.enabled} disabled={disabled} onValueChange={value => void toggle(value)} />
    <ErrorText message={state.error} />
  </View>;
}
