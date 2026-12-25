import { useEffect, useRef, type ComponentProps } from 'react';
import { Animated, Easing } from 'react-native';
import { desktop } from '../theme';
import { settle, spring, useReducedMotion } from '../motion';

// Proportions measured from favicon.svg: a 300-unit circle, 22.5-unit strokes, 53.13° arms.
// Closing lays the arms flat, ^^ to --. Each eye keeps its width and only slims a little (`shut`), so an arm has to get shorter as
// it flattens: each is two pieces that slide over each other, one held at the tip and one at the foot.
const stroke = 0.075, shut = 0.8, reach = 0.1125, piece = reach + stroke, eyes = [[0.251, -1], [0.3635, 1], [0.6363, -1], [0.749, 1]] as const;
const steps = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1, 1.15], lean = steps.map(o => Math.atan(o * 4 / 3)), slide = lean.map(a => reach / 2 * (1 / Math.cos(a) - 1));
type Mood = 'happy' | 'sleep' | 'curious' | 'tired';

// The landing guy's own numbers (home.js, landingFirst): a blink every 1.5-3.5s, 3 in 10 of them double, and a glance every 2.4s.
type Look = readonly [number, number];
const you: Look = [0, 0], glances: readonly Look[] = [[0, 0.9], you, [0.8, -0.4], you, [-0.8, 0.2], you];
/** What a morph moves: his float (so the shape he turns into starts exactly on him), his body and his eyes. */
type Moves = ComponentProps<typeof Animated.View>['style'];
export type GuyParts = { lift: Animated.Value; body?: Moves; eyes?: Moves; busy?: { current: boolean } };
const quick = { useNativeDriver: true, isInteraction: false } as const;

/** How far his float has carried him. */
export const floating = (lift: Animated.Value, size: number) => lift.interpolate({ inputRange: [0, 1], outputRange: [size * 0.025, -size * 0.045] });
/** A circle with ^^ eyes. `gaze` (-1 to 1 each way) points his eyes at something. Large (or `alive`) he blinks and looks around like he does on lynxr.io; small he is flat and still. */
export function LynxrGuy({ size = 100, mood = 'happy', alive = size >= 72, looks = glances, gaze, parts, melt }: { size?: number; mood?: Mood; alive?: boolean; looks?: readonly Look[]; gaze?: Look | null; parts?: GuyParts; /** For when he is the blob: how much of his own ball is left, how big his eyes are, and how far up and in they sit. */ melt?: { body: Animated.AnimatedInterpolation<number> | number; eyes: Animated.AnimatedInterpolation<number> | number; shift?: Animated.AnimatedInterpolation<number> | number } }) {
  const reduced = useReducedMotion(), large = size >= 72, watching = !!gaze, gazeX = gaze?.[0] ?? 0, gazeY = gaze?.[1] ?? 0;
  const rest = mood === 'sleep' ? 0 : mood === 'tired' ? 0.55 : 1;
  const own = useRef(new Animated.Value(0)).current, lift = parts?.lift ?? own, floated = !!parts, busy = parts?.busy;
  const open = useRef(new Animated.Value(rest)).current;
  const look = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  useEffect(() => {
    if (floated) return;
    if (reduced || !large) { lift.setValue(0); return; }
    const float = Animated.loop(Animated.sequence([1, 0].map(toValue =>
      Animated.timing(lift, { toValue, duration: 2500, easing: Easing.inOut(Easing.sin), ...quick }))));
    float.start();
    return () => float.stop();
  }, [floated, large, lift, reduced]);
  useEffect(() => {
    if (reduced || !alive) { open.setValue(rest); look.setValue({ x: 0, y: 0 }); return; }
    let blinkTimer: ReturnType<typeof setTimeout>, lookTimer: ReturnType<typeof setTimeout>, at = 0;
    // Not in the middle of turning into something.
    const blink = (again: boolean) => busy?.current ? wait() : Animated.sequence([
      Animated.timing(open, { toValue: 0, duration: 70, ...quick }),
      Animated.delay(50),
      Animated.timing(open, { toValue: rest, duration: 70, ...quick }),
      Animated.delay(70),
    ]).start(({ finished }) => { if (!finished) return; if (again) blink(false); else wait(); });
    const wait = () => { blinkTimer = setTimeout(() => blink(Math.random() < 0.3), 1500 + Math.random() * 2000); };
    const glance = () => {
      const [x, y] = looks[at++ % looks.length] ?? you;
      Animated.timing(look, { toValue: { x, y }, duration: 420, easing: settle, ...quick }).start();
      lookTimer = setTimeout(glance, 2400);
    };
    // Falling asleep or waking up is a movement, not a jump.
    Animated.timing(open, { toValue: rest, duration: 260, easing: spring, ...quick }).start(({ finished }) => { if (finished && mood !== 'sleep') wait(); });
    if (mood === 'sleep') Animated.timing(look, { toValue: { x: 0, y: 0 }, duration: 260, ...quick }).start();
    else if (!watching) lookTimer = setTimeout(glance, 1200);
    return () => { clearTimeout(blinkTimer); clearTimeout(lookTimer); open.stopAnimation(); look.stopAnimation(); };
  }, [alive, busy, look, looks, mood, open, reduced, rest, watching]);
  // Watching something: his eyes follow it instead of wandering.
  useEffect(() => {
    if (reduced || !watching || mood === 'sleep') return;
    Animated.timing(look, { toValue: { x: gazeX, y: gazeY }, duration: 180, easing: settle, ...quick }).start();
  }, [gazeX, gazeY, look, mood, reduced, watching]);
  // His eyes are laid out at the size they are, not scaled up: iOS goes soft on anything enlarged inside something else that is enlarged,
  // and all of him is, on the loading screen and in the middle of home.
  const grown = typeof melt?.eyes === 'number' ? melt.eyes : 1, big = size * grown;
  return <Animated.View accessible={false} style={{
    height: size, width: size, alignSelf: 'center',
    transform: [{ translateY: floating(lift, size) }],
  }}>
    <Animated.View style={[{ position: 'absolute', inset: 0 }, melt && { opacity: melt.body }]}><Animated.View style={[{ position: 'absolute', inset: 0, borderRadius: size / 2, backgroundColor: desktop.guy }, large ? {
      backgroundImage: `radial-gradient(circle at 36% 26%, #fffefb 0%, ${desktop.guy} 52%, #dfdcd8 100%)`,
      boxShadow: `0px ${size * 0.14}px ${size * 0.3}px rgba(30, 27, 24, .18), 0px ${size * 0.03}px ${size * 0.08}px rgba(30, 27, 24, .08)`,
    } : { boxShadow: `0px 1px ${Math.max(3, size / 9)}px rgba(74, 48, 30, .24)` }, parts?.body]} /></Animated.View>
    <Animated.View style={[{ position: 'absolute', inset: 0 }, parts?.eyes]}>
    <Animated.View style={{ position: 'absolute', left: (size - big) / 2, top: (size - big) / 2, width: big, height: big, transform: [{ translateX: melt?.shift ?? 0 }, { translateY: melt?.shift ?? 0 }, ...(melt && typeof melt.eyes !== 'number' ? [{ scale: melt.eyes }] : []), { translateX: Animated.multiply(look.x, big * 0.1) }, { translateY: Animated.add(Animated.multiply(look.y, big * 0.073), mood === 'curious' ? -big * 0.07 : 0) }] }}>
      {eyes.flatMap(([x, side]) => [-1, 1].map(end => <Animated.View key={`${x}${end}`} style={{
        position: 'absolute', left: (x - piece / 2) * big, top: (0.5 - stroke / 2) * big, width: piece * big, height: stroke * big,
        borderRadius: stroke * big / 2, backgroundColor: desktop.guyEye, transform: [
          { rotate: open.interpolate({ inputRange: steps, outputRange: lean.map(a => `${side * a}rad`) }) },
          { translateX: open.interpolate({ inputRange: steps, outputRange: slide.map(v => end * v * big) }) },
          { scaleY: open.interpolate({ inputRange: [0, 1], outputRange: [shut, 1], extrapolate: 'clamp' }) },
        ],
      }} />))}
    </Animated.View>
    </Animated.View>
  </Animated.View>;
}
