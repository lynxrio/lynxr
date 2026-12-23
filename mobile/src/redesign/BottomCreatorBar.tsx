import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Image, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CreatorData } from '../contracts';
import { studioService } from '../studio/service';
import { newUnscriptedProject } from '../studio/model';
import { creatorContext } from '../studio/intelligence';
import { Icon, NavigationRow, Press } from '../ui';
import { haptic } from '../haptics';
import { LynxrGuy } from '../preview/LynxrGuy';
import { Blob } from './Blob';
import { Sheet } from './Sheet';
import { desktop } from '../theme';
import { FlowError } from './ui';

export function BottomCreatorBar({ owner, data, avatar }: { owner: string; data: CreatorData | null; avatar?: string | null }) {
  const router = useRouter(), inset = useSafeAreaInsets().bottom;
  // From this bar to the real corner of the screen: the page's 22 at the side, its 6 plus the safe area below.
  const under = inset + 6, guy = 80, target = 96, blob = 330;
  const api = useMemo(() => studioService(owner), [owner]);
  const [open, setOpen] = useState(false);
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
          setOpen(false);
          router.push({ pathname: '/studio/[project]', params: { project: saved.id } });
        }
      })
      .catch((e) => {
        if (active.current && identity.current === owner) {
          setError(e instanceof Error ? e.message : 'The camera didn’t open. Try again.');
        }
      })
      .finally(() => {
        lock.current = false;
        if (active.current && identity.current === owner) setBusy(false);
      });
  }

  const go = (path: '/create' | '/inbox' | '/projects') => { setOpen(false); router.push(path); };
  return (
    <View style={{ gap: 6 }}>
      {!open && <FlowError message={error} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingRight: 96 }}>
        <Tab label="Profile and settings" onPress={() => router.push('/settings')}>
          {avatar ? <Image accessible={false} source={{ uri: avatar }} style={{ width: 52, height: 52 }} /> : <Icon name="person.fill" fallback="○" size={22} />}
        </Tab>
        <Tab label="Brands" onPress={() => router.push('/brands')}><Icon name="tag" fallback="○" size={22} /></Tab>
        <Tab label="Library" onPress={() => router.push('/library')}><Icon name="books.vertical" fallback="○" size={22} /></Tab>
        {/* Create: the guy, on a moving blob that grows out of the corner and fills it to both edges. */}
        <View style={{ position: 'absolute', right: -22 - blob / 2, bottom: -under - blob / 2 }}><Blob size={blob} /></View>
        <Press accessibilityRole="button" accessibilityLabel="Create" accessibilityHint="Write a script, film or paste videos" onPress={() => { haptic('hit'); setError(null); setOpen(true); }}
          style={{ position: 'absolute', right: 34 - target / 2, bottom: (inset ? 62 : 50) - under - target / 2, width: target, height: target, alignItems: 'center', justifyContent: 'center' }}>
          <LynxrGuy size={guy} alive />
        </Press>
      </View>
      {open && <Sheet title="What are we making?" close={() => { if (!busy) setOpen(false); }}>
        <FlowError message={error} />
        <View>
          <NavigationRow label="Write a script" detail="Paste a video you like and we write your version" icon="text.quote" disabled={busy} onPress={() => go('/create')} />
          <NavigationRow label={busy ? 'Opening the camera…' : 'Just film'} detail="No script, straight to the camera" icon="video" disabled={busy} onPress={startRecord} />
          <NavigationRow label="Paste a few at once" detail="Save videos to use later" icon="link" disabled={busy} onPress={() => go('/inbox')} />
          <NavigationRow label="Your projects" detail="Everything you’ve filmed" icon="film" disabled={busy} onPress={() => go('/projects')} />
        </View>
      </Sheet>}
    </View>
  );
}

/** Icons only, as drawn: each one carries its name for VoiceOver. */
function Tab({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={{ width: 52, height: 52, borderRadius: 26, overflow: 'hidden', backgroundColor: desktop.surface2, alignItems: 'center', justifyContent: 'center' }}>{children}</Press>;
}
