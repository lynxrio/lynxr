import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import type { CreatorData } from '../contracts';
import { studioService } from '../studio/service';
import { newUnscriptedProject } from '../studio/model';
import { creatorContext } from '../studio/intelligence';
import { FlowError, palette } from './ui';

export function BottomCreatorBar({ owner, data }: { owner: string; data: CreatorData | null }) {
  const router = useRouter();
  const api = useMemo(() => studioService(owner), [owner]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const active = useRef(true);
  const identity = useRef(owner);
  identity.current = owner;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, [owner]);

  function startRecord() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    const now = new Date().toISOString();
    const project = newUnscriptedProject(owner, randomUUID, now);
    if (data) project.creatorContext = creatorContext(data, null, now);
    void api
      .save(project, true)
      .then((saved) => {
        if (active.current && identity.current === owner) {
          router.push({ pathname: '/studio/[project]', params: { project: saved.id } });
        }
      })
      .catch((e) => {
        if (active.current && identity.current === owner) {
          setError(e instanceof Error ? e.message : 'Couldn’t open Studio camera.');
        }
      })
      .finally(() => {
        lock.current = false;
        if (active.current && identity.current === owner) setBusy(false);
      });
  }

  return (
    <View style={styles.wrap}>
      <FlowError message={error} />
      <View style={styles.bar}>
        <NavItem label="Library" onPress={() => router.push('/library')} disabled={busy} />
        <NavItem label="Inbox" onPress={() => router.push('/inbox')} disabled={busy} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Record a video"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={startRecord}
          style={({ pressed }) => [
            styles.recordOuter,
            { opacity: busy ? 0.65 : pressed ? 0.82 : 1 },
          ]}
        >
          <View style={styles.recordInner}>
            {busy ? (
              <ActivityIndicator color={palette.bg} />
            ) : (
              <Text style={styles.recordLabel}>REC</Text>
            )}
          </View>
        </Pressable>
        <NavItem label="Brands" onPress={() => router.push('/brands')} disabled={busy} />
        <NavItem label="Profile" onPress={() => router.push('/settings')} disabled={busy} />
      </View>
    </View>
  );
}

function NavItem({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.navItem, { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}
    >
      <Text style={styles.navLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  navItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  navLabel: {
    fontFamily: 'AlbertSans',
    fontSize: 13,
    fontWeight: '700',
    color: palette.text,
  },
  recordOuter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    padding: 4,
    backgroundColor: palette.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -22,
  },
  recordInner: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
    backgroundColor: palette.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordLabel: {
    fontFamily: 'Anton',
    fontSize: 14,
    letterSpacing: 1,
    color: '#FFFFFF',
  },
});
