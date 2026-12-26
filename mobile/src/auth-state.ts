import type { Session, SupabaseClient } from '@supabase/supabase-js';

/** The saved session is fine, but it needs the internet to renew. */
export const unreachable = 'Couldn’t reach lynxr. Check your connection and try again.';
export type AuthState = { session: Session | null; ready: boolean; error: string | null };
type Auth = Pick<SupabaseClient['auth'], 'getSession' | 'onAuthStateChange'>;
const sessionFor = (session: Session | null) => session?.user.is_anonymous ? null : session;

// Keep promise/bootstrap failures out of logs and do not let an old bootstrap
// replace a later sign-in/sign-out event.
export function observeSession(auth: Auth, update: (state: AuthState) => void, hasStorageIssue = () => false, stored: () => Promise<Session | null> = async () => null, slow = 4000) {
  let active = true;
  let revision = 0;
  const { data: { subscription } } = auth.onAuthStateChange((event, next) => {
    if (!active || event === 'INITIAL_SESSION') return;
    revision++;
    update({ session: sessionFor(next), ready: true, error: null });
  });
  const bootstrapRevision = revision;
  let answered = false;
  // No internet to renew it with. Who they are is on the phone, so they are let in: filming and everything on this phone works without it.
  const letIn = async () => { const session = sessionFor(await stored().catch(() => null)); if (!active || bootstrapRevision !== revision || !session) return false; update({ session, ready: true, error: null }); return true; };
  const wait = setTimeout(() => { if (!answered) void letIn(); }, slow);
  void auth.getSession().then(async ({ data, error }) => {
    answered = true;
    if (error?.name === 'AuthRetryableFetchError' && !hasStorageIssue() && await letIn()) return;
    if (!active || bootstrapRevision !== revision) return;
    update({
      session: sessionFor(data.session), ready: true,
      error: error?.name === 'AuthRetryableFetchError' && !hasStorageIssue() ? unreachable : error || hasStorageIssue() ? 'Couldn’t open the saved session. Unlock your device and try again.' : null,
    });
  }).catch(() => {
    answered = true;
    if (!active || bootstrapRevision !== revision) return;
    update({ session: null, ready: true, error: 'Couldn’t open the saved session. Unlock your device and try again.' });
  });
  return () => { active = false; clearTimeout(wait); subscription.unsubscribe(); };
}
