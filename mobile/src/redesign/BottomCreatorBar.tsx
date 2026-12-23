import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { readProfile } from '../../../shared/creator-profile';
import { useLibrary } from '../library';
import { settle } from '../motion';
import { studioService } from '../studio/service';
import { newUnscriptedProject } from '../studio/model';
import { creatorContext } from '../studio/intelligence';
import { Icon, Press } from '../ui';
import { haptic } from '../haptics';
import { blobIn, corner, Emerge, endOpening, faceIn, useCorner, useTurn } from './Arrive';
import { Avatar } from './Avatar';
import { openPage, usePage } from './pages';
import { Pill } from './Pill';
import { Cards } from './Cards';
import { Blob } from './Blob';
import { MemeBlob, useMeme } from './MemeBlob';
import { BigWin, Says } from './BigWin';
import { endWin, useWin, winLine, winShown } from './win';
import { LynxrGuy } from '../preview/LynxrGuy';
import { Spill } from './Spill';
import { desktop } from '../theme';
import { FlowError } from './ui';

const light = desktop.bg;
/** One bar for profile, library and home. It lives above the pages, so it never moves or restarts when they do. */
export function BottomCreatorBar({ owner }: { owner: string }) {
  const router = useRouter(), shown = usePathname() === '/', inset = useSafeAreaInsets().bottom, { data } = useLibrary();
  const avatar = useMemo(() => { try { return data ? readProfile(data).avatar ?? null : null; } catch { return null; } }, [data]);
  const show = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => { Animated.timing(show, { toValue: shown ? 1 : 0, duration: shown ? 240 : 140, easing: settle, useNativeDriver: true }).start(); }, [shown, show]);
  useCorner(shown);
  // The bar floats low: `floor` is what is left between it and the real bottom of the screen.
  const floor = inset ? 20 : 14, target = 96, { blob, guy, right, bottom: stand } = corner(inset);
  const api = useMemo(() => studioService(owner), [owner]);
  const [open, setOpen] = useState(false);
  // A choice was made: its page opens underneath, then the pink fades away to it.
  const [leaving, setLeaving] = useState(false);
  const meme = useMeme(owner, open || !shown, useTurn() === 'over', usePage());
  // A video did far better than usual: its numbers first, he looks at them, then he reacts.
  const found = useWin(owner), page = usePage(), ready = useTurn() === 'over' && shown && page === 'home' && !open;
  const [winning, setWinning] = useState<'no' | 'numbers' | 'reacting'>('no'), stop = useRef<(() => void) | undefined>(undefined);
  const win = winning === 'no' ? null : found;
  useEffect(() => {
    if (!found || winning !== 'no' || !ready) return;
    const t = setTimeout(() => { setWinning('numbers'); void winShown(); }, 900);
    return () => clearTimeout(t);
  }, [found, winning, ready]);
  useEffect(() => {
    if (winning !== 'numbers') return;
    const t = setTimeout(() => { setWinning('reacting'); haptic('reward'); stop.current = meme.react.current?.(7200); }, 1700);
    return () => clearTimeout(t);
  }, [winning, meme.react]);
  const endReaction = () => { stop.current?.(); stop.current = undefined; setWinning('no'); endWin(); };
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
          setLeaving(true);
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

  const go = (path: '/create' | '/inbox') => { if (leaving) return; setLeaving(true); router.push(path); };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      {win && shown && <BigWin owner={owner} win={win} close={endReaction} />}
      <Animated.View pointerEvents={shown ? 'box-none' : 'none'} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} style={{ opacity: show, height: 64 + floor }}>
        {!open && !!error && <View style={{ position: 'absolute', left: 22, right: 22, bottom: 176, padding: 16, borderRadius: 24, backgroundColor: desktop.bg, boxShadow: desktop.shadowCard }}><FlowError message={error} /></View>}
        {win && winning === 'reacting' && <Says right={196} bottom={stand - 4}>{winLine(win.times)}</Says>}
        <Emerge first style={{ position: 'absolute', left: 22, bottom: floor }}><View pointerEvents={win ? 'none' : 'auto'} accessibilityElementsHidden={!!win} style={{ opacity: win ? 0 : 1 }}>
          <Pill left={22}>{(name, on) => name === 'profile' ? <Avatar photo={avatar} size={42} /> : name === 'library' ? <Cards filled={on} /> : <Icon name={on ? 'house.fill' : 'house'} fallback="⌂" size={25} tint={light} />}</Pill>
        </View></Emerge>
        {/* Create: the guy, on a moving blob that grows out of the corner and fills it to both edges. */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', right: -blob / 2, bottom: -blob / 2, transform: [{ scale: blobIn }, { scale: meme.under }] }}><Blob size={blob} /></Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', right: 0, bottom: 0 }}><MemeBlob at={meme.at} morph={meme.morph} size={blob} guy={{ size: guy, right, bottom: stand }} /></View>
        <Press accessibilityRole="button" accessibilityLabel={win ? 'Close' : 'Create'} accessibilityHint={win ? undefined : 'Write a script, film or paste videos'} onLongPress={() => { if (!win) meme.now.current?.(); }} onPress={() => { if (win) { endReaction(); return; } haptic('hit'); endOpening(); setError(null); setLeaving(false); setOpen(true); }}
          style={{ position: 'absolute', right: right - target / 2, bottom: stand - target / 2, width: target, height: target, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={{ transform: [{ scale: faceIn }] }}><LynxrGuy size={guy} alive parts={meme.parts} gaze={winning === 'numbers' ? [-0.7, -1] : null} /></Animated.View>
        </Press>
      </Animated.View>
      {open && <Spill title="What are we making?" busy={busy} leaving={leaving} blob={blob} guy={guy} at={{ right, bottom: stand }} note={error ? <FlowError message={error} /> : null}
        closed={() => { setOpen(false); setLeaving(false); }}
        rows={[
          { label: 'Write a script', detail: 'Paste a video you like and we write your version', icon: 'text.quote', onPress: () => go('/create') },
          { label: busy ? 'Opening the camera…' : 'Just film', detail: 'No script, straight to the camera', icon: 'video', onPress: startRecord },
          { label: 'Paste a few at once', detail: 'Save videos to use later', icon: 'link', onPress: () => go('/inbox') },
          { label: 'Your projects', detail: 'Everything you’ve filmed', icon: 'film', onPress: () => { if (leaving) return; setLeaving(true); openPage(router, 'library', 'projects'); } },
        ]} />}
    </View>
  );
}
