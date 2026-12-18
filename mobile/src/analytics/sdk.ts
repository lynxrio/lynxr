import type { PostHog as SDK, PostHogOptions } from 'posthog-react-native';
import { allowedRequest, scrubSDKEvent, type AnalyticsConfig } from './policy';
import type { Sink } from './controller';

export const privateOptions: PostHogOptions = {
  persistence: 'memory', captureAppLifecycleEvents: false, enableSessionReplay: false,
  enablePersistSessionIdAcrossRestart: false, personProfiles: 'never', setDefaultPersonProperties: false,
  customAppProperties: {}, preloadFeatureFlags: false, disableRemoteFeatureFlags: true, disableSurveys: true,
  disableGeoip: true, errorTracking: { autocapture: false, exceptionSteps: { enabled: false } },
  rageClickConfig: { enabled: false }, flushAt: 1, maxQueueSize: 20, fetchRetryCount: 0,
  featureFlagsRequestMaxRetries: 0, requestTimeout: 5000, disableCompression: true,
};
export function postHogSink(config: AnalyticsConfig): Sink {
  // Do not import/construct the SDK before configuration + account consent gates pass.
  const { PostHog } = require('posthog-react-native') as typeof import('posthog-react-native');
  let active = true;
  const requests = new Set<AbortController>();
  class ScopedPostHog extends PostHog {
    override async fetch(url: string, options: Parameters<SDK['fetch']>[1]): ReturnType<SDK['fetch']> {
      if (!allowedRequest(config, active, url, options.method)) {
        // Remote config, flags, replay, logs and surveys never reach a server.
        return { status: 200, text: async () => '{}', json: async () => ({}) };
      }
      const controller = new AbortController(); requests.add(controller);
      const abort = () => controller.abort();
      options.signal?.addEventListener('abort', abort);
      if (options.signal?.aborted) abort();
      try { return await super.fetch(url, { ...options, credentials: 'omit', redirect: 'error', signal: controller.signal }); }
      finally { requests.delete(controller); options.signal?.removeEventListener('abort', abort); }
    }
  }
  const client = new ScopedPostHog(config.key, { ...privateOptions, host: config.host,
    before_send: event => active ? scrubSDKEvent(event) : null,
  });
  return {
    capture: ({ event, ...properties }) => { if (active) client.capture(event, properties); },
    stop() {
      if (!active) return; active = false;
      requests.forEach(request => request.abort()); requests.clear();
      // The transport gate is already closed; shutdown cannot flush old-account data.
      void client.optOut().finally(() => client.shutdown(0)).catch(() => {});
    },
  };
}
