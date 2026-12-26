import { analytics } from './analytics';
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Text } from 'react-native';
import { shareInbox } from '../modules/lynxr-share-inbox';
import { setStudioOwner } from './studio/service';
import { observeSession, unreachable } from './auth-state';
import { Offline } from './redesign/Offline';
import type { AuthState } from './auth-state';
import { client, storage } from './native-client';
import { phone } from './phone';
import { Button, ErrorText, Screen, styles } from './ui';

const AuthContext = createContext<Session | null>(null);

export function AuthProvider({ children, loading }: { children: ReactNode; loading: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, ready: false, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!client) return;
    const auth = client.auth;
    storage.clearIssue();
    const stop = observeSession(auth, next => { void shareInbox.setOwner(next.session?.user.id ?? null).catch(() => {}); void analytics.setOwner(next.session?.user.id ?? null); void setStudioOwner(next.session?.user.id ?? null).catch(() => {}); setState(next); }, storage.hasIssue);
    const activate = (state: string | null | undefined) => {
      // Supabase handles refresh failures internally. Never log raw auth errors.
      if (state == null || state === 'active') void auth.startAutoRefresh().catch(() => {});
      else void auth.stopAutoRefresh().catch(() => {});
    };
    const listener = AppState.addEventListener('change', activate);
    activate(AppState.currentState);
    return () => {
      stop();
      void analytics.setOwner(null);
      listener.remove();
      void auth.stopAutoRefresh().catch(() => {});
    };
  }, [attempt]);

  // Once per sign-in and app open, behind everything else. Nothing waits for it, and nothing shows if it fails.
  const who = state.ready && state.session && !state.session.user.is_anonymous ? state.session.user.id : null;
  useEffect(() => { if (who) void phone.check(who); }, [who]);

  if (!state.ready) return loading;
  const again = () => { setState({ session: null, ready: false, error: null }); setAttempt((n) => n + 1); };
  if (state.error === unreachable) return <Screen><Offline retry={again} /></Screen>;
  if (state.error) return <Screen>
    <Text accessibilityRole="header" style={styles.h1}>Open lynxr</Text>
    <ErrorText message={state.error} />
    <Button label="Try again" onPress={again} />
  </Screen>;
  return <AuthContext.Provider value={state.session}>{children}</AuthContext.Provider>;
}

export function useSession() {
  return useContext(AuthContext);
}
