import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { readProfile } from '../../../shared/creator-profile';
import { useLibrary } from '../library';
import { settle } from '../motion';
import { studioService } from '../studio/service';
import { newUnscriptedProject } from '../studio/model';
import { creatorContext } from '../studio/intelligence';
import { Icon } from '../ui';
import { haptic } from '../haptics';
import { blobIn, corner, Emerge, endOpening, faceIn, useCorner, useTurn } from './Arrive';
import { Avatar } from './Avatar';
import { openPage, usePage } from './pages';
import { Pill } from './Pill';
import { Cards } from './Cards';
import { Blob } from './Blob';
import { MemeBlob, useMeme } from './MemeBlob';
import { BigMoment } from './BigMoment';
import { melt, whole } from './look';
import { endMoment, momentShown, useMoment } from './moments';
import { LynxrGuy } from '../preview/LynxrGuy';
import { Spill } from './Spill';
import { desktop } from '../theme';
import { FlowError } from './ui';

const light = desktop.bg;
const faces = { win: 'meme-luffy', first: 'meme-frozen', goal: 'meme-minions', streak: 'meme-elf' } as const;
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
  // Something worth reacting to: the facts first, he looks at them, then he reacts.
  const found = useMoment(owner), page = usePage(), ready = useTurn() === 'over' && shown && page === 'home' && !open;
  const [stage, setStage] = useState<'no' | 'numbers' | 'reacting'>('no'), stop = useRef<(() => void) | undefined>(undefined);
  const win = stage === 'no' ? null : found, kind = found?.kind;
  useEffect(() => {
    if (!found || stage !== 'no' || !ready) return;
    const t = setTimeout(() => { setStage('numbers'); void momentShown(); }, 900);
    return () => clearTimeout(t);
  }, [found, stage, ready]);
  useEffect(() => {
    if (stage !== 'numbers' || !kind) return;
    const t = setTimeout(() => { setStage('reacting'); haptic('reward'); stop.current = meme.react.current?.(faces[kind], 7200); }, 1700);
    return () => clearTimeout(t);
  }, [stage, kind, meme.react]);
  const endReaction = () => { stop.current?.(); stop.current = undefined; setStage('no'); endMoment(); };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // His cheeks colour at once, so a quick tap shows them, then deepen for as long as he is held. They fade if they let go somewhere else.
  const glow = useRef(new Animated.Value(0)).current;
  const tint = (toValue: number, duration: number) => Animated.timing(glow, { toValue, duration, easing: settle, useNativeDriver: true, isInteraction: false });
  const blush = (on: boolean) => { if (whole) (on ? Animated.sequence([tint(0.6, 130), tint(1, 1100)]) : tint(0, 420)).start(); };
  // Held, he looks straight at whoever is holding him, which is also how he starts and ends in the menu.
  const [held, setHeld] = useState(false);
  // Letting go comes just before the tap itself, or just after it when the tap was quick. Either way a tap keeps the pink, and it pours out.
  const pouring = useRef(false);
  const letGo = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(letGo.current), []);
  const under = useRef(new Animated.Value(1)).current;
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
      {win && shown && <BigMoment owner={owner} moment={win} close={endReaction} />}
      <Animated.View pointerEvents={shown ? 'box-none' : 'none'} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} style={{ opacity: show, height: 64 + floor }}>
        {!open && !!error && <View style={{ position: 'absolute', left: 22, right: 22, bottom: 176, padding: 16, borderRadius: 24, backgroundColor: desktop.bg, boxShadow: desktop.shadowCard }}><FlowError message={error} /></View>}
        <Emerge first style={{ position: 'absolute', left: 22, bottom: floor }}><View pointerEvents={win ? 'none' : 'auto'} accessibilityElementsHidden={!!win} style={{ opacity: win ? 0 : 1 }}>
          <Pill left={22}>{(name, on) => name === 'profile' ? <Avatar photo={avatar} size={42} /> : name === 'library' ? <Cards filled={on} /> : <Icon name={on ? 'house.fill' : 'house'} fallback="⌂" size={25} tint={light} />}</Pill>
        </View></Emerge>
        {/* Create: the guy, on a moving blob that grows out of the corner and fills it to both edges. */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', right: -blob / 2, bottom: -blob / 2, opacity: under, transform: [{ scale: blobIn }, { scale: meme.under }] }}><Blob size={blob} /></Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', right: 0, bottom: 0 }}><MemeBlob at={meme.at} morph={meme.morph} size={blob} guy={{ size: guy, right, bottom: stand }} /></View>
        {/* His cheeks answer the press, so he does not shrink as well: shrinking blurred his eyes for as long as he was held. */}
        <Pressable accessibilityRole="button" accessibilityLabel={win ? 'Close' : 'Create'} accessibilityHint={win ? undefined : 'Write a script, film or paste videos'} onPressIn={() => { setHeld(true); pouring.current = false; clearTimeout(letGo.current); if (!win) blush(true); }} onPressOut={() => { setHeld(false); clearTimeout(letGo.current); if (!pouring.current) letGo.current = setTimeout(() => blush(false), 90); }} onPress={() => { if (win) { endReaction(); return; } haptic('hit'); pouring.current = true; clearTimeout(letGo.current); if (whole) tint(1, 130).start(); endOpening(); setError(null); setLeaving(false); setOpen(true); }}
          style={{ position: 'absolute', right: right - target / 2, bottom: stand - target / 2, width: target, height: target, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={{ opacity: under, transform: [{ scale: faceIn }] }}><LynxrGuy size={guy} melt={melt} glow={whole ? glow : undefined} alive parts={meme.parts} gaze={stage === 'numbers' ? [-0.9, -1] : held || open ? [0, 0] : null} /></Animated.View>
        </Pressable>
      </Animated.View>
      {open && <Spill glow={glow} under={under} title="What are we making?" busy={busy} leaving={leaving} blob={blob} guy={guy} at={{ right, bottom: stand }} note={error ? <FlowError message={error} /> : null}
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
