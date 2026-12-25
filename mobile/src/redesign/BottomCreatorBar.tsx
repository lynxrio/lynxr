import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, View, useWindowDimensions, useColorScheme } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { settle, spring, useReducedMotion } from '../motion';
import { Text } from '../ui';
import { haptic } from '../haptics';
import { bar, came, centre, closing, corner, faceIn, middle, perch, seated, useCorner, useTurn, wide } from './Arrive';
import { Drop } from './Drop';
import { across, cameFrom, jumpTo, openPage, pages, slideTo, usePage } from './pages';
import { leaveTool, pages_, tool, toolOf, useBarGone } from './stay';
import { NavBar } from './NavBar';
import { Blob } from './Blob';
import { MemeBlob, useMeme } from './MemeBlob';
import { BigMoment } from './BigMoment';
import { melt } from './look';
import { endMoment, momentShown, useMoment } from './moments';
import { LynxrGuy } from '../preview/LynxrGuy';
import { goTo, goUnder } from './creative';
import { freshPage, rise, tuck, useTucked } from './tuck';
import { aimOf, flood, lands, onSend, pulled, ways, type Aim } from './ways';

// In the bar he looks up at the page and along at the other icons, never at the edge he is up against. On home he looks at each word.
const peeks = [[0.45, -0.5], [0, 0], [0.8, 0], [0, 0], [0.2, -0.9], [0, 0]] as const;
const choices = [[-0.8, 0], [0, 0], [0, -0.9], [0, 0], [0.8, 0], [0, 0]] as const;
const faces = { win: 'meme-luffy', first: 'meme-frozen' } as const;
const native = { useNativeDriver: true, isInteraction: false } as const;
/** How far a finger goes before he is as far as he gets, and how far that is: he stays near the middle, so there is room for the word on the side he is going to. */
const reachOut = 96, goes = { x: 35, y: 48 };
/** From a tap to a page full of colour, slow enough to see which way he went. */
const openMs = 900, glide = Easing.bezier(0.4, 0, 0.35, 1);
/**
 * Lynxr, above the pages, so he walks between them instead of there being one on each. On home he is down by the thumb and is how you make anything:
 * pull him towards a word and its colour spreads out from him. On the other pages he is the home icon, and pressing him goes home. Pressed on home, he reacts.
 */
export function BottomCreatorBar({ owner }: { owner: string }) {
  const path = usePathname(), router = useRouter(), shown = path === '/', inset = useSafeAreaInsets().bottom, { width, height } = useWindowDimensions(), reduced = useReducedMotion();
  // One script or video open over the pages keeps the bar too, until they need the whole screen.
  const using = toolOf(path), gone = useBarGone(), visible = (shown || !!using) && !gone;
  const show = useRef(new Animated.Value(visible ? 1 : 0)).current;
  useCorner(shown);
  const under = bar(inset), target = 104, sink = 32, { blob, guy, right, bottom: stand } = corner(inset), place = middle(height), { far, up } = centre(width, height, inset), seat = seated(width, inset), side = perch(inset), ball = blob * 0.874;
  const night = useColorScheme() === 'dark', tucked = useTucked(), [aim, setAim] = useState<Aim | null>(null);
  const meme = useMeme(owner, !shown || tucked || !!aim, useTurn() === 'over', usePage());
  // Something worth reacting to: the facts first, he looks at them, then he reacts.
  const found = useMoment(owner), page = usePage(), ready = useTurn() === 'over' && shown && page === 'home' && !tucked && !aim;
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
  // A moment has its card to look at, so he gives it the page and reacts from the corner.
  const aside = useRef(new Animated.Value(1)).current;
  useEffect(() => { Animated.timing(aside, { toValue: win ? 0 : 1, duration: reduced ? 0 : 480, easing: settle, ...native }).start(); }, [!!win, aside, reduced]);
  // Down from the middle of the screen once the page is there: down on home, in the bar on the others, and in between while the pages slide. With a card up, off to the side of it.
  const home = useMemo(() => Animated.multiply(came, Animated.multiply(aside, Animated.multiply(across.interpolate({ inputRange: [0, width], outputRange: [1, 0], extrapolate: 'clamp' }), pages_))), [aside, width]);
  const low = useMemo(() => { const i = pages.indexOf('editor'); return Animated.add(tool, across.interpolate({ inputRange: [width * (i - 1), width * i, width * (i + 1)], outputRange: [0, 1, 0], extrapolate: 'clamp' })); }, [width]);
  const between = (a: number, b: number) => came.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const inBar = useMemo(() => Animated.multiply(came, aside), [aside]);
  const spot = (opening: number, watching: number, sitting: number, stood: number) => Animated.add(between(opening, watching), Animated.add(inBar.interpolate({ inputRange: [0, 1], outputRange: [0, sitting - watching] }), home.interpolate({ inputRange: [0, 1], outputRange: [0, stood - sitting] })));

  // He gives a little under the finger, wide and low, and springs back.
  const squish = useRef(new Animated.Value(0)).current;
  const give = (on: boolean) => Animated.timing(squish, { toValue: on ? 1 : 0, duration: on ? 110 : 420, easing: on ? settle : spring, ...native }).start();
  const [held, setHeld] = useState(false);

  const state = useRef({ aim: null as Aim | null, armed: false, going: false, /** How far he has been pulled, 0 to 1. */ pull: 0, timers: [] as ReturnType<typeof setTimeout>[] }).current;
  // How much of the colour is there. Gone once a page has opened, and back only for the next pull, so none of it is left to flash.
  const veil = useRef(new Animated.Value(1)).current;
  const point = (next: Aim | null) => { if (next !== state.aim) { if (next) veil.setValue(1); state.aim = next; setAim(next); } };
  const arm = (on: boolean) => { if (on !== state.armed) { state.armed = on; if (on) haptic('tap'); } };
  const reset = () => { state.going = false; arm(false); point(null); flood.setValue(0); pulled.setValue({ x: 0, y: 0 }); };
  useEffect(() => () => { state.timers.forEach(clearTimeout); }, [state]);
  useEffect(() => { if (using) freshPage(); }, [path]);
  useEffect(() => {
    const fade = (to: number, duration: number, then?: () => void) => Animated.timing(show, { toValue: to, duration: reduced ? 0 : duration, easing: settle, ...native }).start(({ finished }) => { if (finished) then?.(); });
    const settleIn = (to: number) => Animated.timing(tool, { toValue: to, duration: reduced ? 0 : 420, easing: glide, ...native }).start();
    if (!visible) { fade(0, 140, () => { if (!using) tool.setValue(0); }); return; }
    if (!using) { settleIn(0); fade(1, 240); return; }
    settleIn(1); fade(1, 240);
  }, [visible, using, reduced, show]);
  /** One move with no stops in it: he leans that way as the colour reaches out, and it keeps going until it fills the page. Then the new page opens under it and it fades straight off that. */
  function leave(to: Aim) {
    if (state.going) return;
    const way = ways[to], tab = to === 'record' ? 'teleprompter' : to === 'editor' ? 'editor' : null;
    if (reduced) { reset(); if (tab) { cameFrom(tab, 'home'); slideTo(tab); } else goTo(router, way.to); return; }
    // Already pulled part of the way, there is that much less to do.
    const left = 1 - state.pull * 0.4, ms = Math.round(openMs * left);
    state.going = true; point(to); arm(false); haptic('tap');
    state.timers.push(setTimeout(() => haptic('hit'), ms * 0.55));
    Animated.timing(pulled, { toValue: { x: way.x * goes.x, y: way.y * goes.y }, duration: ms * 0.6, easing: glide, ...native }).start();
    // Under his colour he goes to the bar, and is out of sight until it has cleared.
    if (tab) Animated.timing(show, { toValue: 0, duration: 100, delay: ms - 110, easing: settle, ...native }).start();
    Animated.timing(flood, { toValue: 2, duration: ms, easing: state.pull > 0.5 ? settle : glide, ...native }).start(() => {
      if (tab) { cameFrom(tab, 'home'); jumpTo(tab); } else goUnder(router, way.to);
      Animated.timing(veil, { toValue: 0, duration: 240, delay: 100, easing: settle, ...native }).start(() => { reset(); if (tab) Animated.timing(show, { toValue: 1, duration: 240, easing: settle, ...native }).start(); });
    });
  }
  function back() {
    arm(false);
    Animated.timing(flood, { toValue: 0, duration: 240, easing: settle, ...native }).start(({ finished }) => { if (finished && !state.going) point(null); });
    Animated.spring(pulled, { toValue: { x: 0, y: 0 }, stiffness: 260, damping: 15, mass: 0.8, ...native }).start();
  }
  const act = useRef({ leave, back }); act.current = { leave, back };
  // A tapped word does the same thing a pull does, from the start.
  useEffect(() => onSend(to => { if (!state.going && !state.aim) { state.pull = 0; act.current.leave(to); } }), [state]);
  const free = shown && page === 'home' && !win, can = useRef(free); can.current = free;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => can.current && !state.going && Math.hypot(g.dx, g.dy) > 4,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { pulled.stopAnimation(); flood.stopAnimation(); },
    onPanResponderMove: (_, g) => {
      if (state.going) return;
      // He comes along easily at first and less and less after that. There is nothing below, so he hardly goes down at all.
      const far = Math.hypot(g.dx, g.dy), most = far <= reachOut ? far : reachOut + (far - reachOut) * 0.22, by = far ? most / far : 0;
      const x = g.dx * by * goes.x / reachOut, y = g.dy * by * (g.dy > 0 ? 0.35 : goes.y / reachOut), to = aimOf(g.dx, g.dy), way = to && ways[to];
      pulled.setValue({ x, y }); point(to);
      const along = way ? g.dx * way.x + g.dy * way.y : 0;
      state.pull = Math.max(0, Math.min(1, along / reachOut)); flood.setValue(state.pull); arm(lands(to, g.dx, g.dy, 0, 0));
    },
    onPanResponderRelease: (_, g) => { const to = aimOf(g.dx, g.dy); if (to && lands(to, g.dx, g.dy, g.vx, g.vy)) act.current.leave(to); else act.current.back(); },
    onPanResponderTerminate: () => act.current.back(),
  }), [state]);
  const press = () => {
    if (win) { endReaction(); return; }
    if (using) { haptic('tick'); rise(); leaveTool(() => openPage(router, 'home')); return; }
    if (page !== 'home') { haptic('tick'); rise(); slideTo('home'); return; }
    // Poked: he has something to say about it.
    haptic('tap'); meme.poke();
  };

  const way = ways[aim ?? 'record'];
  const down = (by: number) => ({ translateY: tuck.interpolate({ inputRange: [0, 1], outputRange: [0, by] }) });
  const box = Math.ceil(right + blob / 2), tall = Math.ceil(stand + blob / 2);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0 }}>
      {aim && <Drop aim={aim} veil={veil} />}
      {win && shown && <BigMoment owner={owner} moment={win} close={endReaction} />}
      <Animated.View pointerEvents={visible ? 'box-none' : 'none'} accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'} style={{ position: 'absolute', inset: 0, opacity: show }}>
        {/* Behind him, and gone while there is a card to read or a colour filling the page. */}
        <Animated.View pointerEvents={win ? 'none' : 'box-none'} accessibilityElementsHidden={!!win} style={{ position: 'absolute', left: 0, right: 0, bottom: under.floor, alignItems: 'center', opacity: Animated.multiply(aside, flood.interpolate({ inputRange: [1, 1.4], outputRange: [1, 0], extrapolate: 'clamp' })), transform: [down(under.tall + under.floor + 40)] }}><NavBar /></Animated.View>
        <Animated.View {...pan.panHandlers} pointerEvents="box-none" style={{ position: 'absolute', right: 0, bottom: 0, width: box, height: tall, transformOrigin: [box - right, tall - stand, 0], transform: [
          { translateX: pulled.x }, { translateY: pulled.y }, down(seat.bottom - 6),
          // Over a page with its own button at the bottom he goes all the way.
          { translateY: Animated.multiply(tuck, Animated.multiply(low, 60)) },
          // Popping in is part of this one size: iOS goes soft on his eyes when something inside here changes size.
          { translateX: spot(far, right - side.right, right - seat.right, right - width / 2) }, { translateY: spot(up, stand - side.bottom, stand - seat.bottom, stand + place.y - height) }, { scale: Animated.multiply(faceIn, spot(wide, place.ball / ball, seat.ball / ball, place.ball / ball)) },
        ] }}>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', right: right - blob / 2, bottom: stand - blob / 2, opacity: night ? meme.under : Animated.multiply(closing.opacity, meme.under), transform: [down(sink), { scale: night ? 1 : closing.scale }, { scaleX: squish.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }, { scaleY: squish.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] }) }] }}><Blob size={blob} /></Animated.View>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', right: 0, bottom: 0, transform: [down(sink)] }}><MemeBlob at={meme.at} morph={meme.morph} size={blob} guy={{ right, bottom: stand }} /></Animated.View>
          <Pressable accessible={!!win} accessibilityRole="button" accessibilityLabel="Close" onPressIn={() => { setHeld(true); give(true); }} onPressOut={() => { setHeld(false); give(false); }} onPress={press}
            style={{ position: 'absolute', right: right - target / 2, bottom: stand - target / 2, width: target, height: target, borderRadius: target / 2 }}>
            <Animated.View style={{ position: 'absolute', left: (target - guy) / 2, bottom: (target - guy) / 2, transform: [down(14), { translateY: squish.interpolate({ inputRange: [0, 1], outputRange: [0, 5] }) }] }}><LynxrGuy size={guy} melt={melt && { ...melt, shift: 0 }} alive looks={page === 'home' && !using ? choices : peeks} parts={meme.parts} gaze={stage === 'numbers' ? [-0.9, -1] : aim ? [way.x * 0.9, way.y] : held ? [0, 0] : null} /></Animated.View>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
