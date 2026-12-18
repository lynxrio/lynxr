import { safeEvent, type AnalyticsConfig, type UsageEvent } from './policy';
export type AnalyticsState = { configured: boolean; ready: boolean; enabled: boolean; error: string | null };
export type Sink = { capture: (event: UsageEvent) => void; stop: () => void };
type Preferences = { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<unknown> };
export function createAnalytics(config: AnalyticsConfig | null, storage: Preferences, factory: (config: AnalyticsConfig) => Sink) {
  let state: AnalyticsState = { configured: !!config, ready: false, enabled: false, error: null };
  let owner: string | null = null, initialized = false, epoch = 0, sink: Sink | null = null;
  let writes: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const preferenceKey = (id: string) => `lynxr.analytics-consent.v1:${id}`; // Local only; never sent to PostHog.
  const publish = (patch: Partial<AnalyticsState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const stop = () => { const previous = sink; sink = null; try { previous?.stop(); } catch { /* Analytics never blocks app work. */ } };
  function start() {
    if (!config || !owner || !state.enabled || sink) return;
    try { sink = factory(config); }
    catch { stop(); publish({ enabled: false, error: 'Usage analytics is unavailable.' }); }
  }
  return {
    getState: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    async setOwner(next: string | null) {
      if (initialized && owner === next) return;
      initialized = true; owner = next; const current = ++epoch;
      stop(); publish({ ready: false, enabled: false, error: null });
      if (!next || !config) { publish({ ready: true }); return; }
      try {
        await writes.catch(() => {});
        if (current !== epoch) return;
        const saved = await storage.getItem(preferenceKey(next));
        if (current !== epoch) return;
        publish({ ready: true, enabled: saved === 'yes' }); start();
      } catch { if (current === epoch) publish({ ready: true, enabled: false, error: 'Couldn’t read your analytics preference. Analytics stays off.' }); }
    },
    async setConsent(enabled: boolean) {
      if (!owner || !config || !state.ready) return;
      const current = ++epoch, id = owner;
      // Revoke synchronously, before asynchronous persistence or SDK cleanup.
      if (!enabled) { stop(); publish({ enabled: false, error: null }); }
      try {
        // Serialize writes so a slow opt-in cannot overwrite a later opt-out.
        const write = writes.catch(() => {}).then(() => storage.setItem(preferenceKey(id), enabled ? 'yes' : 'no'));
        writes = write;
        await write;
        if (current !== epoch) return;
        publish({ enabled, error: null }); if (enabled) start();
      } catch { if (current === epoch) { stop(); publish({ enabled: false, error: 'Couldn’t save your analytics preference. Analytics is off for this session; try again.' }); } }
    },
    capture(expectedOwner: string, event: UsageEvent) {
      if (expectedOwner !== owner || !state.enabled || !state.ready || !sink) return;
      const clean = safeEvent(event);
      if (clean) { try { sink.capture(clean); } catch { /* Never break recording/auth/export. */ } }
    },
  };
}
