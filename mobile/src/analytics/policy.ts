export type ScreenName = 'library' | 'create' | 'formats' | 'projects' | 'script' | 'studio' | 'settings';
export type UsageEvent =
  | { event: 'mobile_screen_viewed'; screen: ScreenName }
  | { event: 'mobile_studio_stage_viewed'; stage: 'shots' | 'edit' | 'export' }
  | { event: 'mobile_generation_acknowledged'; kind: 'original' | 'brand' }
  | { event: 'mobile_recording_saved' }
  | { event: 'mobile_export_completed' }
  | { event: 'mobile_handoff_result'; destination: 'instagram' | 'tiktok' | 'other'; method: 'system_share' | 'photos'; outcome: 'saved' | 'shared' | 'cancelled' | 'failed' }
  | { event: 'mobile_sign_up_completed'; method: 'email_otp' | 'email_direct' | 'apple' | 'google' }
  | { event: 'mobile_subscription_purchased' }
  | { event: 'mobile_subscription_restored' };
export type AnalyticsConfig = { key: string; host: string };
export function analyticsConfig(input: { enabled?: string; key?: string; host?: string; localTest?: string; development: boolean }): AnalyticsConfig | null {
  if (input.enabled !== '1' || input.localTest === '1' || input.development) return null;
  const key = input.key?.trim() ?? '', host = input.host?.trim() ?? '';
  // Project ingestion tokens only; never accept personal/admin API tokens.
  if (!/^(phc_|ph_project_)[a-zA-Z0-9_-]+$/.test(key)) return null;
  if (!['https://us.i.posthog.com', 'https://eu.i.posthog.com'].includes(host)) return null;
  return { key, host };
}
export function screenName(segments: readonly string[]): ScreenName | null {
  const route = segments.filter(s => s !== '(creator)').join('/');
  const names: Record<string, ScreenName> = { '': 'library', index: 'library', create: 'create', formats: 'formats', projects: 'projects', settings: 'settings', 'scripts/[id]': 'script', 'studio/[project]': 'studio' };
  return Object.hasOwn(names, route) ? names[route]! : null;
}
const oneOf = (value: unknown, values: readonly string[]) => typeof value === 'string' && values.includes(value);
/** Rebuild the payload from fixed enums; never spread arbitrary user/error properties. */
export function safeEvent(raw: unknown): UsageEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  switch (e.event) {
    case 'mobile_screen_viewed': return oneOf(e.screen, ['library', 'create', 'formats', 'projects', 'script', 'studio', 'settings']) ? { event: e.event, screen: e.screen as ScreenName } : null;
    case 'mobile_studio_stage_viewed': return oneOf(e.stage, ['shots', 'edit', 'export']) ? { event: e.event, stage: e.stage as 'shots' | 'edit' | 'export' } : null;
    case 'mobile_generation_acknowledged': return oneOf(e.kind, ['original', 'brand']) ? { event: e.event, kind: e.kind as 'original' | 'brand' } : null;
    case 'mobile_recording_saved': case 'mobile_export_completed': case 'mobile_subscription_purchased': case 'mobile_subscription_restored': return { event: e.event };
    case 'mobile_sign_up_completed': return oneOf(e.method, ['email_otp', 'email_direct', 'apple', 'google']) ? { event: e.event, method: e.method as 'email_otp' | 'email_direct' | 'apple' | 'google' } : null;
    case 'mobile_handoff_result': return oneOf(e.destination, ['instagram', 'tiktok', 'other']) && oneOf(e.method, ['system_share', 'photos']) && oneOf(e.outcome, ['saved', 'shared', 'cancelled', 'failed'])
      ? { event: e.event, destination: e.destination as 'instagram' | 'tiktok' | 'other', method: e.method as 'system_share' | 'photos', outcome: e.outcome as 'saved' | 'shared' | 'cancelled' | 'failed' } : null;
    default: return null;
  }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Defense against SDK-added metadata. Rebuild properties and force person processing off. */
export function scrubSDKEvent(raw: { event: string; properties?: Record<string, unknown>; uuid?: string; timestamp?: Date }) {
  const clean = safeEvent({ ...raw.properties, event: raw.event });
  if (!clean) return null;
  const { event, ...properties } = clean;
  // SDK 5 supplies anonymous identity in the transport envelope, after this hook.
  const result: Record<string, string | boolean> = { ...properties, $geoip_disable: true };
  for (const key of ['$session_id', '$window_id']) {
    const value = raw.properties?.[key];
    if (typeof value === 'string' && uuid.test(value)) result[key] = value;
  }
  return { event, properties: result, options: { process_person_profile: false as const }, ...(raw.uuid && uuid.test(raw.uuid) ? { uuid: raw.uuid } : {}), ...(raw.timestamp instanceof Date ? { timestamp: raw.timestamp } : {}) };
}
export function allowedRequest(config: AnalyticsConfig, active: boolean, url: string, method: string) {
  if (!active || method !== 'POST') return false;
  try { const u = new URL(url); return u.origin === config.host && u.pathname === '/i/v1/analytics/events' && !u.search && !u.hash && !u.username && !u.password; }
  catch { return false; }
}
