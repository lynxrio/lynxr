import type { ReactNode } from 'react';
import { Children, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { ActivityIndicator, Animated, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text as NativeText, TextInput as NativeInput, View, type PressableProps, type StyleProp, type TextStyle, type TextProps, type TextInputProps, type ViewStyle, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from './Backdrop';
import { LynxrGuy } from './preview/LynxrGuy';
import { settle, useReducedMotion } from './motion';
import { useLoading } from './redesign/Arrive';
import { desktop, face, margin, radius, space, type } from './theme';
export { useReducedMotion } from './motion';

export const color = {
  ink: desktop.text, dim: desktop.muted, text2: desktop.text2, panel: desktop.flat, bg: desktop.bg,
  edge: desktop.line, bad: desktop.bad, softInk: desktop.surface2, fill: desktop.fill,
  onFill: desktop.onFill, glass: desktop.glass, accent: desktop.accent,
};

export const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: margin, paddingTop: space.sm, paddingBottom: 40, gap: 20, flexGrow: 1 },
  card: { backgroundColor: desktop.surface, borderRadius: radius.section, padding: 18, gap: space.md, boxShadow: desktop.shadowCard },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  grow: { flex: 1, flexBasis: 190 },
  kicker: { color: color.dim, fontSize: type.meta, fontWeight: '600' },
  h1: { color: color.ink, fontSize: type.title, lineHeight: 37, fontWeight: '700', letterSpacing: -0.9 },
  h2: { color: color.ink, fontSize: type.section, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  body: { color: color.ink, fontSize: type.body, lineHeight: 24 },
  dim: { color: color.dim, fontSize: type.detail, lineHeight: 21 },
  error: { color: color.bad, fontSize: type.detail, lineHeight: 21, fontWeight: '500' },
  loud: { color: color.ink, fontFamily: face.loud, textTransform: 'uppercase' },
  input: {
    minHeight: 52, backgroundColor: color.panel, color: color.ink, borderColor: desktop.fieldEdge,
    borderWidth: 1.5, borderRadius: radius.control, fontSize: 17, paddingHorizontal: 16, paddingVertical: 13,
  },
  button: { minHeight: 52, flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center', borderRadius: desktop.pillRadius, paddingHorizontal: 22, paddingVertical: 13, backgroundColor: desktop.action },
  secondary: { backgroundColor: color.softInk },
  buttonText: { color: desktop.onAction, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  centered: { justifyContent: 'center', alignItems: 'center', padding: margin, gap: 20 },
  spread: { gap: 8 },
  wordmark: { color: color.ink, fontFamily: face.wordmark, fontSize: 22, fontWeight: '700', letterSpacing: -1 },
  pill: { alignSelf: 'flex-start', backgroundColor: color.softInk, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { color: color.text2, fontSize: 14, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: color.edge },
  mono: { color: color.dim, fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
});

/** Our words are drawn lowercase. Pass `own` for people's text, names, links and legal wording. */
/** Tight letters pull the words together too, so in big titles each space gets that back and a little more. The letters stay as they are. */
function spaced(children: ReactNode, style: StyleProp<TextStyle>): ReactNode {
  const { letterSpacing = 0, fontSize = 0 } = StyleSheet.flatten(style) ?? {};
  if (letterSpacing > -0.35 || fontSize < 18) return children;
  return Children.map(children, child => typeof child === 'string' && child.includes(' ')
    ? child.split(/( +)/).map((part, i) => part.startsWith(' ') ? <NativeText key={i} style={{ letterSpacing: fontSize * 0.09 }}>{part}</NativeText> : part) : child);
}
export function Text({ style, own = false, children, ...props }: TextProps & { own?: boolean }) {
  return <NativeText {...props} style={[{ color: color.ink, textTransform: own ? 'none' : 'lowercase' }, style]}>{spaced(children, style)}</NativeText>;
}

/** Giant statement line: six words or fewer, one at a time. Sizes to its container. */
export function Loud({ children, size, style, ...props }: TextProps & { size: number }) {
  return <NativeText adjustsFontSizeToFit maxFontSizeMultiplier={1.15} {...props}
    style={[styles.loud, { fontSize: size, lineHeight: size * 1.02, letterSpacing: -size * 0.035 }, style]}>{spaced(children, { fontSize: size, letterSpacing: -1 })}</NativeText>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/** Every pressable shape gives slightly under the finger. */
export function Press({ style, onPressIn, onPressOut, ...props }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion(), scale = useRef(new Animated.Value(1)).current;
  const to = (toValue: number) => { if (!reduced) Animated.timing(scale, { toValue, duration: 250, easing: settle, useNativeDriver: true, isInteraction: false }).start(); };
  return <AnimatedPressable {...props} onPressIn={e => { to(0.965); onPressIn?.(e); }} onPressOut={e => { to(1); onPressOut?.(e); }}
    style={[style, { transform: [{ scale }] }]} />;
}

export function Field({ style, onFocus, onBlur, ...props }: TextInputProps & { ref?: import('react').Ref<import('react').ComponentRef<typeof NativeInput>> }) {
  const [focused, setFocused] = useState(false);
  return <NativeInput placeholderTextColor={color.dim} selectionColor={color.ink} keyboardAppearance="light" {...props}
    onFocus={e => { setFocused(true); onFocus?.(e); }} onBlur={e => { setFocused(false); onBlur?.(e); }}
    style={[styles.input, style, focused && { borderColor: color.ink }]} />;
}

/** `bar`: the shared bottom bar floats over this page, so it runs to the bottom edge, leaves room to scroll clear of the blob, and has no backdrop of its own. */
type Box = import('react').ComponentRef<typeof View>;
const Reveals = createContext<((opened: Box) => void) | null>(null);
/** Something that just opened on a page: the page moves up so it can be read, clear of the bottom bar. */
export function Reveal({ on, children, style }: { on: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reveal = useContext(Reveals), view = useRef<Box>(null), was = useRef(on);
  useEffect(() => {
    const opened = on && !was.current; was.current = on;
    if (!opened || !reveal) return;
    const wait = setTimeout(() => { if (view.current) reveal(view.current); }, 60);
    return () => clearTimeout(wait);
  }, [on, reveal]);
  return <View ref={view} collapsable={false} style={style}>{children}</View>;
}

export function Screen({ children, header, footer, bar, contentStyle, scrollKey, onRefresh, refreshing = false }: { onRefresh?: () => void; refreshing?: boolean; children: ReactNode; header?: ReactNode; footer?: ReactNode; bar?: boolean; contentStyle?: ViewStyle; scrollKey?: string }) {
  const scroll = useRef<import('react').ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { if (scrollKey !== undefined) scroll.current?.scrollTo({y:0,animated:false}); }, [scrollKey]);
  const top = useSafeAreaInsets().top, at = useRef(0), reduced = useReducedMotion(), { height } = useWindowDimensions();
  const reveal = useCallback((opened: Box) => opened.measureInWindow((_x, y, _w, tall) => {
    // Up far enough to show the end of it, but never so far that its start leaves the top.
    const by = Math.min(y + tall - (height - (bar ? 116 : 40)), y - 180);
    if (by > 0) scroll.current?.scrollTo({ y: at.current + by, animated: !reduced });
  }), [bar, height, reduced]);
  const page = <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    {header}
    <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={[styles.content, contentStyle, bar && { paddingBottom: 188 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={32} onScroll={e => { at.current = e.nativeEvent.contentOffset.y; }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.dim} /> : undefined}>
      <Reveals.Provider value={reveal}>{children}</Reveals.Provider>
    </ScrollView>
    {footer}
  </KeyboardAvoidingView>;
  // The three pages of the bottom bar share the one backdrop behind them (Pager).
  if (bar) return <View style={[styles.screen, { paddingTop: top }]}>{page}</View>;
  return <View style={styles.screen}><Backdrop/><SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>{page}</SafeAreaView></View>;
}

export function Wordmark() {
  return <View accessible accessibilityLabel="lynxr" style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
    <LynxrGuy size={30} /><Text style={styles.wordmark}>lynxr</Text>
  </View>;
}

/** `secondary` is a light neutral pill; `quiet` is a plain text link. One primary per screen. */
export function Button({ label, onPress, secondary, quiet, disabled, testID, compact, busy = false, accessibilityLabel, own }: {
  label: string; onPress: () => void; secondary?: boolean; quiet?: boolean; disabled?: boolean; testID?: string; compact?: boolean; busy?: boolean; accessibilityLabel?: string; own?: boolean;
}) {
  const off = disabled || busy, soft = secondary || quiet;
  return <Press testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: off, busy }} disabled={off}
    onPress={onPress} style={[styles.button, secondary && styles.secondary, compact && { minHeight: 44, paddingVertical: 9, paddingHorizontal: 16 },
      off && !soft && { backgroundColor: desktop.disabled }, quiet && { backgroundColor: 'transparent' }]}>
    {busy && <ActivityIndicator accessible={false} color={desktop.onDisabled} />}
    <Text own={own} style={[styles.buttonText, soft && { color: color.ink, fontWeight: '600' }, off && { color: desktop.onDisabled }, (compact || quiet) && { fontSize: 15 }]}>{label}</Text>
  </Press>;
}

export function Back({ onPress, label = 'Back to home', disabled }: { onPress: () => void; label?: string; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={8}
    style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -12, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.5 : 1 })}>
    <Icon name="chevron.left" fallback="‹" size={20} />
  </Pressable>;
}

/** Waiting, empty, stuck and finished moments: the guy keeps people company. */
export function Moment({ title, detail, mood, size = 104, children }: { title: string; detail?: string; mood?: 'happy' | 'sleep' | 'curious' | 'tired'; size?: number; children?: ReactNode }) {
  return <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
    <View style={{ marginBottom: 18 }}><LynxrGuy size={size} mood={mood} /></View>
    <Text style={[styles.h2, { textAlign: 'center' }]}>{title}</Text>
    {detail && <Text style={[styles.dim, { textAlign: 'center', maxWidth: 300 }]}>{detail}</Text>}
    {children && <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 12 }}>{children}</View>}
  </View>;
}

/** The page behind the blob while the app opens (Opening draws the blob). The words are for VoiceOver. */
export function Loading({ label }: { label: string }) {
  useLoading();
  return <View style={styles.screen} accessible accessibilityLabel={label} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite"><Backdrop /></View>;
}

export function LoadingCard({label}:{label:string}) {
  const reduced=useReducedMotion();
  const opacity=useRef(new Animated.Value(1)).current;
  useEffect(()=>{
    if(reduced){opacity.setValue(1);return;}
    const animation=Animated.loop(Animated.sequence([
      Animated.timing(opacity,{toValue:0.4,duration:700,useNativeDriver:true}),
      Animated.timing(opacity,{toValue:1,duration:700,useNativeDriver:true}),
    ]));animation.start();return()=>animation.stop();
  },[opacity,reduced]);
  return <View style={styles.card} accessibilityLiveRegion="polite" accessibilityState={{busy:true}}>
    <Text style={styles.dim}>{label}</Text>
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{gap:10,opacity}}>
      {[100,82,60].map(width=><View key={width} style={{height:12,width:`${width}%`,borderRadius:6,backgroundColor:color.softInk}}/>)}
    </Animated.View>
  </View>;
}

export function ErrorText({ message }: { message: string | null }) {
  return message ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{message}</Text> : null;
}

/** Static symbols avoid decorative motion. Labels belong to their parent control. */
export function Icon({ name, fallback, size = 20, tint = color.ink }: {
  name: SymbolViewProps['name']; fallback: string; size?: number; tint?: string;
}) {
  return Platform.OS === 'ios' ? <SymbolView name={name} size={size} tintColor={tint} accessible={false} />
    : <Text accessible={false} style={{ fontSize: size, color: tint }}>{fallback}</Text>;
}

/** Rows sit on the page with a hairline between them, not in boxes. */
export function NavigationRow({ label, detail, icon, onPress, disabled = false, own }: {
  label: string; detail?: string; icon: SymbolViewProps['name']; onPress: () => void; disabled?: boolean; own?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 58, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: color.edge, opacity: disabled ? 0.45 : pressed ? 0.55 : 1 })}>
    <Icon name={icon} fallback="›" size={21} tint={color.ink} />
    <View style={{ flex: 1, gap: 2 }}><Text own={own} style={[styles.body, { fontWeight: '500' }]}>{label}</Text>{detail && <Text style={styles.dim}>{detail}</Text>}</View>
    <Icon name="chevron.right" fallback="›" size={13} tint={color.dim} />
  </Pressable>;
}

export function ToggleRow({ label, detail, value, onValueChange, disabled = false }: {
  label: string; detail?: string; value: boolean; onValueChange: (value: boolean) => void; disabled?: boolean;
}) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 }}>
    <View style={{ flex: 1, gap: 4 }}><Text style={styles.body}>{label}</Text>{detail && <Text style={styles.dim}>{detail}</Text>}</View>
    <Switch accessibilityLabel={label} disabled={disabled} value={value} onValueChange={onValueChange} trackColor={{ true: desktop.action }} />
  </View>;
}

/** Children stay mounted so collapsing never discards a form or its pending draft. */
export function Disclosure({ label, detail, children, initialOpen = false }: { label: string; detail?: string; children: ReactNode; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return <View style={{ gap: open ? 12 : 0 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1, gap: 4 }}><Text style={[styles.body, { fontWeight: '600' }]}>{label}</Text>{detail && <Text style={styles.dim}>{detail}</Text>}</View>
      <Icon name={open ? 'chevron.up' : 'chevron.down'} fallback={open ? '⌃' : '⌄'} size={14} tint={color.dim} />
    </Pressable>
    <Reveal on={open} style={!open && { display: 'none' }}><View accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>{children}</View></Reveal>
  </View>;
}

export function Progress({ value, total, label }: { value: number; total: number; label: string }) {
  const percent = total > 0 ? Math.max(0, Math.min(100, value / total * 100)) : 0;
  return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: value }} style={{ height: 6, borderRadius: 3, backgroundColor: color.softInk, overflow: 'hidden' }}>
    <View style={{ width: `${percent}%`, height: '100%', backgroundColor: desktop.action }} />
  </View>;
}

export function JourneySteps({ steps, current }: { steps: string[]; current: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    {steps.map((step, i) => <View key={step} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {i > 0 && <Icon name="chevron.right" fallback="›" size={10} tint={color.dim} />}
      <Text accessibilityLabel={`${i + 1}. ${step}${i === current ? ', current step' : ''}`} style={{ fontSize: 14, fontWeight: i === current ? '700' : '400', color: i === current ? color.ink : color.dim }}>{step}</Text>
    </View>)}
  </View>;
}
