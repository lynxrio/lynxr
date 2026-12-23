import type { SupabaseClient } from '@supabase/supabase-js';
import type { Adaptation, Database } from './contracts';
import { videoUrl } from './video-url';

export type Brand = { id: string; name: string; description?: string };
export function ownedBrands(legacy: unknown, snapshot?: Snapshot): Brand[] {
  const byId = new Map<string, Brand>();
  for (const b of [...(Array.isArray(legacy) ? legacy : []), ...(snapshot?.brands ?? [])]) {
    if (b && typeof b.id === 'string' && b.id && typeof b.name === 'string' && b.name.trim()) {
      byId.set(b.id, { id: b.id, name: b.name, ...(typeof b.description === 'string' ? { description: b.description } : {}) });
    }
  }
  return [...byId.values()];
}
export type Snapshot = { enabled: boolean; deletionPending: boolean; brands: Brand[]; jobs: Adaptation[];
  allowance: { used: number; granted: number; plan: string; next_room_at?: string | null } };
export type DeletionStatus = 'checking' | 'pending' | 'clear' | 'unavailable';
export type Submission = { id: string; userId: string; url: string; brand: string; consent: true; contract?:'creator-v1' };
export type DurableStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };

const messages: Record<string, string> = {
  allowance_exhausted: 'You’ve used your free scripts for now. You get more when they renew.',
  mobile_unavailable: 'We can’t write scripts right now. Everything you saved is still here.',
  free_release_only: 'The app only works with free accounts right now. Contact support for access.',
  deletion_pending: 'Your account is being deleted, so you can’t make new scripts.',
  source_unavailable: 'We couldn’t open that video. Check that the link is public and you have permission to use it.',
  processing_failed: 'That one didn’t work. It didn’t count against your scripts, so try again.',
  interrupted: 'That got cut off. Try again.',
  retry_limit: 'We tried this one too many times. Contact support.',
  idempotency_conflict: 'Something about this one changed. Contact support before trying again.',
};
export function jobMessage(code?: string) { return code && messages[code] || 'That didn’t go through. Check your connection and try again.'; }

export function deletionPending(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) ||
      !Object.hasOwn(snapshot, 'deletionPending'))
    throw new Error('Couldn’t verify account deletion status. Try again.');
  const pending = Reflect.get(snapshot, 'deletionPending');
  if (typeof pending !== 'boolean')
    throw new Error('Couldn’t verify account deletion status. Try again.');
  return pending;
}

export function canRequestDeletion(status: DeletionStatus): boolean {
  return status === 'clear';
}

export function mobileApi(client: SupabaseClient<Database>, userId: string) {
  async function owner() {
    const { data, error } = await client.auth.getSession();
    if (error || !data.session || data.session.user.is_anonymous || data.session.user.id !== userId)
      throw new Error('Your account changed. Sign in again.');
  }
  async function call<T>(name: keyof Database['public']['Functions'], args?: Record<string, unknown>): Promise<T> {
    await owner();
    // The narrow RPC union is fixed by this module, never caller-controlled URLs.
    const { data, error } = await client.rpc(name, args as never);
    await owner();
    if (error) throw new Error(jobMessage(error.message));
    return data as T;
  }
  return {
    snapshot: () => call<Snapshot>('mobile_snapshot'),
    submit: (s: Submission) => {
      if (s.userId !== userId) throw new Error('This request belongs to another account.');
      return call<string>('mobile_submit_job', { p_id: s.id, p_url: videoUrl(s.url), p_brand: s.brand, p_consent: s.consent });
    },
    retry: (id: string) => call<string>('mobile_retry_job', { p_id: id }),
    brand: (id: string, name: string, description: string) => call<string>('mobile_create_brand', { p_id: id, p_name: name.trim(), p_description: description.trim() }),
    deletion: () => call<string>('mobile_request_deletion'),
    report: (id: string, reason: string) => call<null>('mobile_report_script', { p_id: id, p_reason: reason }),
  };
}

/** Persist before sending; network ambiguity retains the original idempotency UUID. */
export function submissionOutbox(storage: DurableStorage, userId: string) {
  const key = `lynxr.pending.${userId}`;
  return {
    async load(): Promise<Submission | null> {
      const raw = await storage.getItem(key);
      if (!raw) return null;
      const s = JSON.parse(raw) as Submission;
      if (s.userId !== userId || typeof s.id !== 'string' || s.consent !== true || typeof s.brand !== 'string')
        throw new Error('Saved request is invalid.');
      videoUrl(s.url);
      return s;
    },
    async save(s: Submission) {
      if (s.userId !== userId) throw new Error('Account mismatch');
      const old = await this.load();
      if (old && JSON.stringify(old) !== JSON.stringify(s)) throw new Error('Resolve your pending request first.');
      await storage.setItem(key, JSON.stringify(s));
    },
    clear: () => storage.removeItem(key),
  };
}
