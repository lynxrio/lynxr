import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { desktop } from '../theme';
import { settle, spring, useReducedMotion } from '../motion';

// Proportions measured from favicon.svg: a 300-unit circle, 22.5-unit strokes, 53.13° arms.
const stroke = 0.075, arm = 0.2625, eyes = [[0.251, -53.13], [0.3635, 53.13], [0.6363, -53.13], [0.749, 53.13]] as const;
type Mood = 'happy' | 'sleep' | 'curious' | 'tired';

// The landing guy's own numbers (home.js, landingFirst): a blink every 1.5-3.5s, 3 in 10 of them double, and a glance every 2.4s.
type Look = readonly [number, number];
const you: Look = [0, 0], glances: readonly Look[] = [[0, 0.9], you, [0.8, -0.4], you, [-0.8, 0.2], you];
const quick = { useNativeDriver: true, isInteraction: false } as const;

/** A circle with ^^ eyes. Large (or `alive`) he blinks and looks around like he does on lynxr.io; small he is flat and still. */
export function LynxrGuy({ size = 100, mood = 'happy', alive = size >= 72, looks = glances }: { size?: number; mood?: Mood; alive?: boolean; looks?: readonly Look[] }) {
  const reduced = useReducedMotion(), large = size >= 72;
  const rest = mood === 'sleep' ? 0.14 : mood === 'tired' ? 0.55 : 1;
  const lift = useRef(new Animated.Value(0)).current;
  const open = useRef(new Animated.Value(rest)).current;
  const look = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  useEffect(() => {
    if (reduced || !large) { lift.setValue(0); return; }
    const float = Animated.loop(Animated.sequence([1, 0].map(toValue =>
      Animated.timing(lift, { toValue, duration: 2500, easing: Easing.inOut(Easing.sin), ...quick }))));
    float.start();
    return () => float.stop();
  }, [large, lift, reduced]);
  useEffect(() => {
    if (reduced || !alive) { open.setValue(rest); look.setValue({ x: 0, y: 0 }); return; }
    let blinkTimer: ReturnType<typeof setTimeout>, lookTimer: ReturnType<typeof setTimeout>, at = 0;
    const blink = (again: boolean) => Animated.sequence([
      Animated.timing(open, { toValue: 0.08, duration: 70, ...quick }),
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
    else lookTimer = setTimeout(glance, 1200);
    return () => { clearTimeout(blinkTimer); clearTimeout(lookTimer); open.stopAnimation(); look.stopAnimation(); };
  }, [alive, look, looks, mood, open, reduced, rest]);
  return <Animated.View accessible={false} style={{
    height: size, width: size, borderRadius: size / 2, alignSelf: 'center', backgroundColor: desktop.guy,
    ...(large ? {
      backgroundImage: `radial-gradient(circle at 36% 26%, #fffefb 0%, ${desktop.guy} 52%, #e2dcd7 100%)`,
      boxShadow: `0px ${size * 0.14}px ${size * 0.3}px rgba(96, 62, 58, .13), 0px ${size * 0.04}px ${size * 0.72}px rgba(238, 149, 205, .2)`,
    } : { boxShadow: `0px 1px ${Math.max(3, size / 9)}px rgba(74, 48, 30, .24)` }),
    transform: [{ translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [size * 0.025, -size * 0.045] }) }],
  }}>
    <Animated.View style={{ position: 'absolute', inset: 0, transform: [{ translateX: Animated.multiply(look.x, size * 0.1) }, { translateY: Animated.add(Animated.multiply(look.y, size * 0.073), mood === 'curious' ? -size * 0.07 : 0) }, { scaleY: open }] }}>
      {eyes.map(([x, angle]) => <View key={x} style={{
        position: 'absolute', left: (x - arm / 2) * size, top: (0.5 - stroke / 2) * size, width: arm * size, height: stroke * size,
        borderRadius: size, backgroundColor: desktop.guyEye, transform: [{ rotate: `${angle}deg` }],
      }} />)}
    </Animated.View>
  </Animated.View>;
}
