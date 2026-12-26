/**
 * Lightweight, PII-safe production error reporter (Sentry DSN envelope endpoint).
 * Activates only in production when EXPO_PUBLIC_SENTRY_DSN is set.
 * Never logs or transmits emails, bearer tokens, or secret keys.
 */
export type SentryTarget = { endpoint: string; key: string };

export function parseSentryDsn(raw: string | undefined): SentryTarget | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' || !u.username) return null;
    const projectId = u.pathname.replace(/^\/+/, '').split('/')[0];
    if (!/^\d+$/.test(projectId)) return null;
    return {
      endpoint: `https://${u.host}/api/${projectId}/store/`,
      key: u.username,
    };
  } catch {
    return null;
  }
}

export function scrubErrorText(message: string): string {
  return message
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g, '[email]')
    .replace(/\b(?:Bearer\s+)?[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g, '[jwt]')
    .replace(/\b(?:sb_secret_|sk_live_|sk_test_|sk-|re_|ghp_)[A-Za-z0-9_-]+/g, '[secret]')
    .slice(0, 600);
}

let installed = false;
let target: SentryTarget | null = null;

export function startErrorTracking(
  dsn = process.env.EXPO_PUBLIC_SENTRY_DSN,
  isDev = typeof __DEV__ !== 'undefined' && __DEV__,
): boolean {
  if (installed || isDev) return false;
  target = parseSentryDsn(dsn);
  if (!target) return false;
  installed = true;

  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler?: () => (e: unknown, isFatal?: boolean) => void; setGlobalHandler?: (fn: (e: unknown, isFatal?: boolean) => void) => void } }).ErrorUtils;
  if (utils?.setGlobalHandler) {
    const prev = utils.getGlobalHandler?.();
    utils.setGlobalHandler((err, isFatal) => {
      void captureError(err, isFatal ? 'fatal' : 'error');
      prev?.(err, isFatal);
    });
  }
  return true;
}

export async function captureError(
  error: unknown,
  level: 'error' | 'fatal' = 'error',
  request: typeof fetch = fetch,
): Promise<boolean> {
  if (!target) return false;
  const name = error instanceof Error ? error.name : 'Error';
  const rawMessage = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const payload = {
    level,
    platform: 'javascript',
    environment: 'production',
    exception: {
      values: [{ type: name.slice(0, 80), value: scrubErrorText(rawMessage) }],
    },
    timestamp: Math.floor(Date.now() / 1000),
  };
  try {
    const res = await request(target.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${target.key}`,
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}
