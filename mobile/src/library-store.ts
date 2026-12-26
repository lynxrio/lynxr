import type { CreatorData } from './contracts';

export type LibraryState = { data?: CreatorData; error: string | null; loading: boolean };

// Per-account, memory-only state. deactivate invalidates late responses and clears
// the snapshot; this store is never shared between authenticated route trees.
export function libraryStore(read: () => Promise<CreatorData>) {
  let snapshot: LibraryState = { error: null, loading: false };
  let version = 0;
  let active = true;
  const listeners = new Set<() => void>();
  const publish = (next: LibraryState) => {
    snapshot = next;
    listeners.forEach((notify) => notify());
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    async refresh() {
      if (!active) return;
      const request = ++version;
      // What went wrong stays up until this try has an answer, so the page doesn't blink away and back.
      publish({ ...snapshot, loading: true });
      try {
        const data = await read();
        if (active && request === version) publish({ data, error: null, loading: false });
      } catch {
        if (active && request === version) publish({
          ...snapshot, error: 'Couldn’t refresh your library. Check your connection and try again.', loading: false,
        });
      }
    },
    /** Something just saved, there at once, whether or not the next refresh gets through. */
    patch(data: Partial<CreatorData>) {
      if (!active) return;
      version++;
      publish({ data: { ...snapshot.data, ...data }, error: null, loading: false });
    },
    activate() { active = true; },
    deactivate() {
      active = false;
      version++;
      publish({ error: null, loading: false });
    },
  };
}
