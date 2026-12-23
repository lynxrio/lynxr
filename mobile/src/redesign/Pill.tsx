import { useEffect, useMemo, useRef, type ComponentType, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, useWindowDimensions, type ViewProps } from 'react-native';
import { haptic } from '../haptics';
import { settle, spring, useReducedMotion } from '../motion';
import { LiquidGlass, nativeView } from './native-view';
import { across, felt, pages, slideTo, usePage, type Page } from './pages';

const tab = 64, tall = 64, edge = 5, native = { useNativeDriver: true, isInteraction: false } as const;
// Before liquid glass: a dark blur, which needs more ink over it to carry the icons.
const Blur: ComponentType<ViewProps> | null = LiquidGlass ? null : nativeView('DarkGlassView');
const round = tall / 2, drop = (tall - edge * 2) / 2;
const names: Record<Page, string> = { profile: 'Profile and settings', library: 'Library', home: 'Home' };
/**
 * Profile, library and home on dark glass, with a lighter bubble on the one you are on. The bubble follows the pages when they are swiped.
 * Hold it and it comes along under your finger, a little bigger; the page only changes when you let go.
 */
export function Pill({ left, children }: { left: number; children: (page: Page, on: boolean) => ReactNode }) {
  const page = usePage(), reduced = useReducedMotion(), { width } = useWindowDimensions();
  // `mine` is 1 while the finger (or the glide after it) decides where the bubble is, 0 while the pages do.
  const mine = useRef(new Animated.Value(0)).current, own = useRef(new Animated.Value(0)).current, held = useRef(new Animated.Value(0)).current, pull = useRef(new Animated.Value(0)).current;
  const now = useRef({ page, reduced, over: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined, rest: undefined as ReturnType<typeof setTimeout> | undefined }).current;
  now.page = page; now.reduced = reduced;
  useEffect(() => () => { clearTimeout(now.timer); clearTimeout(now.rest); }, [now]);
  const pan = useMemo(() => {
    const last = pages.length - 1, under = (x: number) => Math.max(0, Math.min(last, Math.floor((x - edge) / tab)));
    const place = (x: number) => Math.max(0, Math.min(last * tab, x - edge - tab / 2));
    let start = 0;
    const grow = (to: 0 | 1) => { if (now.reduced) held.setValue(0); else Animated.timing(held, { toValue: to, duration: to ? 180 : 320, easing: to ? settle : spring, ...native }).start(); };
    const cross = (i: number) => { if (i !== now.over) { now.over = i; haptic('tick'); } };
    // A drop of glass: longer and thinner the faster it is pulled, and round again when it stops.
    const drag = (speed: number) => { if (!now.reduced) Animated.spring(pull, { toValue: Math.min(1, Math.abs(speed) / 0.9), stiffness: 260, damping: 16, mass: 0.7, ...native }).start(); clearTimeout(now.rest); now.rest = setTimeout(() => Animated.spring(pull, { toValue: 0, stiffness: 200, damping: 11, mass: 0.7, ...native }).start(), 70); };
    const settleOn = (i: number) => {
      felt.current = true;
      const there = () => { clearTimeout(now.timer); now.timer = setTimeout(() => { mine.setValue(0); felt.current = false; }, 520); };
      if (now.reduced) own.setValue(i * tab); else Animated.timing(own, { toValue: i * tab, duration: 300, easing: settle, ...native }).start();
      grow(0); there(); slideTo(pages[i]!);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (_, g) => {
        // Counted from the bar's own left edge: a touch only knows where it is within the one icon it landed on.
        clearTimeout(now.timer); start = g.x0 - left;
        const from = pages.indexOf(now.page);
        now.over = from; own.stopAnimation(); own.setValue(from * tab); mine.setValue(1); grow(1);
        const i = under(start); cross(i);
        // Touching another one brings the bubble to it straight away.
        if (i !== from) Animated.timing(own, { toValue: i * tab, duration: now.reduced ? 0 : 240, easing: settle, ...native }).start();
      },
      onPanResponderMove: (_, g) => { if (Math.abs(g.dx) < 4 && now.over === under(start)) return; const x = start + g.dx; own.stopAnimation(); own.setValue(place(x)); cross(under(x)); drag(g.vx); },
      onPanResponderRelease: (_, g) => settleOn(under(start + g.dx)),
      onPanResponderTerminate: () => settleOn(pages.indexOf(now.page)),
    });
  }, [held, left, mine, now, own, pull]);
  const paged = across.interpolate({ inputRange: [0, width * (pages.length - 1)], outputRange: [0, tab * (pages.length - 1)], extrapolate: 'clamp' });
  const x = Animated.add(Animated.multiply(paged, Animated.subtract(1, mine)), Animated.multiply(own, mine)), grown = (to: number) => held.interpolate({ inputRange: [0, 1], outputRange: [1, to] });
  return <Animated.View style={{ width: tab * pages.length + edge * 2, height: tall, borderRadius: tall / 2, boxShadow: '0px 8px 26px rgba(60, 36, 40, .22)', transform: [{ scale: grown(1.045) }] }}>
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round }, !LiquidGlass && { overflow: 'hidden' }]}>
      {LiquidGlass ? <LiquidGlass glassEffectStyle="clear" colorScheme="dark" tintColor="rgba(36, 14, 25, .6)" style={[StyleSheet.absoluteFill, { borderRadius: round }]} />
        : <>{Blur && <Blur style={StyleSheet.absoluteFill} />}<View style={[StyleSheet.absoluteFill, { borderRadius: round, backgroundColor: Blur ? 'rgba(24, 19, 22, .6)' : 'rgba(24, 19, 22, .92)', borderWidth: 1, borderColor: 'rgba(255, 253, 251, .24)' }]} /></>}
    </View>
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: edge, top: edge, width: tab, height: tall - edge * 2, transform: [{ translateX: x }] }}>
      <Animated.View style={{ flex: 1, transform: [{ scaleX: grown(1.16) }, { scaleY: grown(1.08) }, { scaleX: pull.interpolate({ inputRange: [0, 1], outputRange: [1, 1.24] }) }, { scaleY: pull.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }) }] }}>
        {LiquidGlass ? <LiquidGlass glassEffectStyle="clear" colorScheme="light" style={[StyleSheet.absoluteFill, { borderRadius: drop }]} />
          : <View style={[StyleSheet.absoluteFill, { borderRadius: drop, backgroundColor: 'rgba(255, 253, 251, .2)' }]} />}
      </Animated.View>
    </Animated.View>
    <View {...pan.panHandlers} style={{ position: 'absolute', inset: 0, paddingHorizontal: edge, flexDirection: 'row' }}>
      {/* Fingers go to the bar as a whole; each one is still a button for VoiceOver. */}
      {pages.map(name => <Pressable key={name} pointerEvents="box-only" accessibilityRole="button" accessibilityLabel={names[name]} accessibilityState={{ selected: name === page }} onPress={() => slideTo(name)} style={{ width: tab, height: tall, alignItems: 'center', justifyContent: 'center' }}>{children(name, name === page)}</Pressable>)}
    </View>
  </Animated.View>;
}
