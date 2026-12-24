import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { readProfile } from '../../../shared/creator-profile';
import { useLibrary } from '../library';
import { settle, spring } from '../motion';
import { studioService } from '../studio/service';
import { Icon } from '../ui';
import { haptic } from '../haptics';
import { blobIn, corner, Emerge, endOpening, faceIn, useCorner, useTurn } from './Arrive';
import { Avatar } from './Avatar';
import { usePage } from './pages';
import { Pill } from './Pill';
import { Cards } from './Cards';
import { Blob } from './Blob';
import { MemeBlob, useMeme } from './MemeBlob';
import { BigMoment } from './BigMoment';
import { melt, whole } from './look';
import { endMoment, momentShown, useMoment } from './moments';
import { LynxrGuy } from '../preview/LynxrGuy';
import { Spill } from './Spill';
import { goThrough, onCreative, setCreative, takeAgain, type Way } from './creative';
import { rise, tuck, useTucked } from './tuck';
import { TakeCover } from '../studio/TakeCover';
import { selected, type Project } from '../studio/model';
import { editable, postable } from './waiting';
import { Tools } from './Tools';
import { desktop } from '../theme';

const light = desktop.bg;
const faces = { win: 'meme-luffy', first: 'meme-frozen', goal: 'meme-minions', streak: 'meme-elf' } as const;
/** One bar for profile, library and home. It lives above the pages, so it never moves or restarts when they do. */
export function BottomCreatorBar({ owner }: { owner: string }) {
  const path = usePathname(), before = useRef(path), router = useRouter(), shown = path === '/', inset = useSafeAreaInsets().bottom, { data } = useLibrary();
  const avatar = useMemo(() => { try { return data ? readProfile(data).avatar ?? null : null; } catch { return null; } }, [data]);
  const show = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => { Animated.timing(show, { toValue: shown ? 1 : 0, duration: shown ? 240 : 140, easing: settle, useNativeDriver: true }).start(); }, [shown, show]);
  useCorner(shown);
  // The bar floats low: `floor` is what is left between it and the real bottom of the screen.
  const floor = inset ? 20 : 14, target = 96, sink = 78, stay = 24, { blob, guy, right, bottom: stand } = corner(inset);
  const api = useMemo(() => studioService(owner), [owner]);
  const [open, setOpen] = useState(false), tucked = useTucked();
  // Where the pink leads this time. null is the menu.
  // A choice was made: its page opens underneath, then the pink fades away to it.
  const [leaving, setLeaving] = useState(false);
  const meme = useMeme(owner, open || !shown || tucked, useTurn() === 'over', usePage());
  // Something worth reacting to: the facts first, he looks at them, then he reacts.
  const found = useMoment(owner), page = usePage(), ready = useTurn() === 'over' && shown && page === 'home' && !open && !tucked;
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
  // He gives a little under the finger, wide and low, and springs back.
  const squish = useRef(new Animated.Value(0)).current;
  const give = (on: boolean) => Animated.timing(squish, { toValue: on ? 1 : 0, duration: on ? 110 : 420, easing: on ? settle : spring, useNativeDriver: true, isInteraction: false }).start();
  // Held, he looks straight at whoever is holding him, which is also how he starts and ends in the menu.
  const [held, setHeld] = useState(false);
  const under = useRef(new Animated.Value(1)).current;
  // Coming back to creative mode after a page they opened from it: it is simply there again.
  const [again, setAgain] = useState(false);
  const [mine, setMine] = useState<Project[]>([]);
  function create(back = false) {
    clearTimeout(coming.current); setAgain(back); endOpening(); setLeaving(false); setOpen(true);
    void api.list().then(all => setMine(all.filter(p => !p.damaged).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))).catch(() => {});
  }
  useEffect(() => { const from = before.current; before.current = path; if (shown && takeAgain(from)) create(true); }, [path]);
  const coming = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(coming.current), []);
  useEffect(() => onCreative(back => {
    if (back) { if (!open) create(true); return; }
    if (open || !shown) return;
    if (win) endReaction();
    rise(); create();
  }));
  const press = () => { if (win) { endReaction(); return; } haptic('hit'); if (!tucked) { create(); return; }
    // Up first, and the pink is made ready on the way so it comes as he lands.
    rise(); clearTimeout(coming.current); coming.current = setTimeout(() => create(), 110); };
  useEffect(() => { setCreative(open); return () => setCreative(false); }, [open]);

  const go = (path: Way) => { if (leaving) return; setLeaving(true); goThrough(router, path); };
  const edits = mine.filter(editable), posts = mine.filter(postable), waiting = (n: number, what: string) => n ? `${n} ${what}` : null;
  const seen = edits.slice(0, 2).map(p => { const shot = p.shots.find(s => selected(p, s)), take = shot && selected(p, shot); return <View key={p.id} style={{ width: 50, height: 76, borderWidth: 3, borderColor: desktop.text, backgroundColor: light, padding: 3 }}><View style={{ flex: 1 }}><TakeCover fill owner={owner} project={p.id} file={take?.file} start={shot?.trimStart} /></View></View>; });
  // Scrolling down, the bar goes all the way off, its shadow too, and lynxr goes until his top peeks over the edge. His eyes go less far than he does, so they are still looking at you.
  const down = (by: number) => ({ translateY: tuck.interpolate({ inputRange: [0, 1], outputRange: [0, by] }) });
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      {win && shown && <BigMoment owner={owner} moment={win} close={endReaction} />}
      <Animated.View pointerEvents={shown ? 'box-none' : 'none'} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} style={{ opacity: show, height: 64 + floor }}>
        <Animated.View style={{ position: 'absolute', left: 22, bottom: floor, transform: [down(floor + 64 + 24)] }}><Emerge first><View pointerEvents={win ? 'none' : 'auto'} accessibilityElementsHidden={!!win} style={{ opacity: win ? 0 : 1 }}>
          <Pill left={22}>{(name, on) => name === 'profile' ? <Avatar photo={avatar} size={42} /> : name === 'library' ? <Cards filled={on} /> : <Icon name={on ? 'house.fill' : 'house'} fallback="⌂" size={25} tint={light} />}</Pill>
        </View></Emerge></Animated.View>
        <Tools on={ready && !tucked && stage === 'no' && !found && meme.at === null} press={press} />
        {/* Create: the guy, on a moving blob that grows out of the corner and fills it to both edges. */}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', right: -blob / 2, bottom: -blob / 2, opacity: under, transform: [down(sink), { scale: meme.under }, { scaleX: squish.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }, { scaleY: squish.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] }) }] }}><Blob size={blob} pour={blobIn} /></Animated.View>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', right: 0, bottom: 0, transform: [down(sink)] }}><MemeBlob at={meme.at} morph={meme.morph} size={blob} guy={{ size: guy, right, bottom: stand }} /></Animated.View>
        <Pressable accessibilityRole="button" accessibilityLabel={win ? 'Close' : 'Creative mode'} accessibilityHint={win ? undefined : 'Script, record, edit or post'} onPressIn={() => { setHeld(true); give(true); }} onPressOut={() => { setHeld(false); give(false); }} onPress={press}
          style={{ position: 'absolute', right: right - target / 2, bottom: tucked ? 0 : stand - target / 2, width: target, height: tucked ? stand : target }}>
          <Animated.View style={{ position: 'absolute', left: (target - guy) / 2, bottom: (tucked ? stand : target / 2) - guy / 2, opacity: under, transform: [down(stand - stay), { scale: faceIn }, { translateY: squish.interpolate({ inputRange: [0, 1], outputRange: [0, 5] }) }] }}><LynxrGuy size={guy} melt={melt} alive parts={meme.parts} gaze={stage === 'numbers' ? [-0.9, -1] : held || open ? [0, 0] : null} /></Animated.View>
        </Pressable>
      </Animated.View>
      {open && <Spill again={again} under={under} busy={false} leaving={leaving} blob={blob} guy={guy} at={{ right, bottom: stand }}
        closed={() => { setOpen(false); setLeaving(false); }}
        layers={[
          { label: 'Script', detail: 'Paste a link or your own', tone: 'coal', picture: 'script', onPress: () => go('/script') },
          { label: 'Record', detail: 'With a script or without', tone: 'ice', picture: 'record', onPress: () => go('/record') },
          { label: 'Editor', detail: waiting(edits.length, 'to edit') ?? 'Nothing filmed yet', tone: 'gold', picture: 'editor', show: seen, onPress: () => go('/editor') },
          { label: 'Post', detail: waiting(posts.length, 'ready to go') ?? 'Nothing finished yet', tone: 'plum', picture: 'post', onPress: () => go('/post') },
        ]} />}
    </View>
  );
}
