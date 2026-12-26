import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import { creatorApi } from './creator-api';
import { entries, hasWork } from './contracts';
import type { CreatorData } from './contracts';
import { libraryStore } from './library-store';
import type { LibraryState } from './library-store';
import { mobileApi } from './jobs';
import { libraryReader } from './library-read';
import { client } from './native-client';
import { haptic } from './haptics';
import { looking } from './writing';

type Library = LibraryState & { refresh: () => Promise<void>; patch: (data: Partial<CreatorData>) => void };
const LibraryContext = createContext<Library | null>(null);

export function LibraryProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const store = useMemo(() => libraryStore(libraryReader(
    () => creatorApi(client!, userId).read(), () => mobileApi(client!, userId).snapshot(),
  )), [userId]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [foreground, setForeground] = useState(AppState.currentState == null || AppState.currentState === 'active');

  useEffect(() => {
    const listener = AppState.addEventListener('change', (next) => setForeground(next === 'active'));
    return () => { listener.remove(); };
  }, []);
  useEffect(() => {
    store.activate();
    return () => store.deactivate();
  }, [store]);
  useEffect(() => { if (foreground) void store.refresh(); }, [foreground, store]);
  const active = entries(state.data).some(hasWork);
  // A script that finishes while the person is here is a win they can feel.
  const waiting = useRef(new Set<string>());
  useEffect(() => {
    const jobs = entries(state.data);
    if (foreground && jobs.some(job => job.status === 'done' && waiting.current.has(job.id) && !looking.has(job.id))) haptic('reward');
    waiting.current = new Set(jobs.filter(hasWork).map(job => job.id));
  }, [foreground, state.data]);
  useEffect(() => {
    if (!foreground) return;
    const timer = setInterval(() => {
      if (!store.getSnapshot().loading) void store.refresh();
    }, active ? 15000 : 60000);
    return () => clearInterval(timer);
  }, [active, foreground, store]);

  return <LibraryContext.Provider value={{ ...state, refresh: store.refresh, patch: store.patch }}>
    {children}
  </LibraryContext.Provider>;
}

export function useLibrary(): Library {
  const state = useContext(LibraryContext);
  if (!state) throw new Error('Library is available only in a signed-in route');
  return state;
}
