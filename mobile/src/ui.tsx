import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { ActivityIndicator, Animated, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text as NativeText, TextInput as NativeInput, View, type PressableProps, type StyleProp, type TextProps, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppearance } from './appearance';
import { Backdrop } from './Backdrop';
import { LynxrGuy } from './preview/LynxrGuy';
import { settle, useReducedMotion } from './motion';
import { desktop, face, margin, radius, space, type } from './theme';
export { useReducedMotion } from './motion';
export { useAppearance, AppearanceProvider, AppearancePicker } from './appearance';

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
export function Text({ style, own = false, ...props }: TextProps & { own?: boolean }) {
  const { palette, isDark } = useAppearance();
  const darkRemap = isDark && (style === styles.dim || style === styles.kicker || style === styles.mono)
    ? { color: palette.muted }
    : isDark && style === styles.error
      ? { color: palette.bad }
      : isDark && style === styles.pillText
        ? { color: palette.text2 }
        : undefined;
  return <NativeText {...props} style={[{ color: palette.text, textTransform: own ? 'none' : 'lowercase' }, style, darkRemap]} />;
}

/** Giant statement line: six words or fewer, one at a time. Sizes to its container. */
export function Loud({ children, size, style, ...props }: TextProps & { size: number }) {
  const { palette } = useAppearance();
  return <NativeText adjustsFontSizeToFit maxFontSizeMultiplier={1.15} {...props}
    style={[styles.loud, { color: palette.text, fontSize: size, lineHeight: size * 1.02, letterSpacing: -size * 0.035 }, style]}>{children}</NativeText>;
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
  const { palette, isDark } = useAppearance();
  return <NativeInput placeholderTextColor={palette.muted} selectionColor={palette.accent} keyboardAppearance={isDark ? 'dark' : 'light'} {...props}
    onFocus={e => { setFocused(true); onFocus?.(e); }} onBlur={e => { setFocused(false); onBlur?.(e); }}
    style={[styles.input, { backgroundColor: palette.flat, color: palette.text, borderColor: palette.fieldEdge }, style, focused && { borderColor: palette.text }]} />;
}

export function Screen({ children, header, footer, contentStyle, scrollKey, onRefresh, refreshing = false }: { onRefresh?: () => void; refreshing?: boolean; children: ReactNode; header?: ReactNode; footer?: ReactNode; contentStyle?: ViewStyle; scrollKey?: string }) {
  const scroll = useRef<import('react').ComponentRef<typeof ScrollView>>(null);
  const { palette } = useAppearance();
  useEffect(() => { if (scrollKey !== undefined) scroll.current?.scrollTo({y:0,animated:false}); }, [scrollKey]);
  return <View style={styles.screen}><Backdrop/><SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {header}
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={[styles.content, contentStyle]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.muted} /> : undefined}>
        {children}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  </SafeAreaView></View>;
}

export function Wordmark() {
  const { palette } = useAppearance();
  return <View accessible accessibilityLabel="lynxr teleprompter and editor" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <LynxrGuy size={32} />
    <View style={{ gap: 0 }}>
      <Text style={[styles.wordmark, { color: palette.text, lineHeight: 23 }]}>lynxr</Text>
      <Text style={{ fontSize: 11, fontWeight: '600', color: palette.muted, letterSpacing: 0.1 }}>teleprompter + editor</Text>
    </View>
  </View>;
}

/** `secondary` is a light neutral pill; `quiet` is a plain text link. One primary per screen. */
export function Button({ label, onPress, secondary, quiet, disabled, testID, compact, busy = false, accessibilityLabel, own }: {
  label: string; onPress: () => void; secondary?: boolean; quiet?: boolean; disabled?: boolean; testID?: string; compact?: boolean; busy?: boolean; accessibilityLabel?: string; own?: boolean;
}) {
  const { palette } = useAppearance();
  const off = disabled || busy, soft = secondary || quiet;
  return <Press testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: off, busy }} disabled={off}
    onPress={onPress} style={[styles.button, { backgroundColor: palette.action }, secondary && { backgroundColor: palette.surface2 }, compact && { minHeight: 44, paddingVertical: 9, paddingHorizontal: 16 },
      off && !soft && { backgroundColor: palette.disabled }, quiet && { backgroundColor: 'transparent' }]}>
    {busy && <ActivityIndicator accessible={false} color={palette.onDisabled} />}
    <Text own={own} style={[styles.buttonText, { color: palette.onAction }, soft && { color: palette.text, fontWeight: '600' }, quiet && { color: palette.text2 }, off && { color: palette.onDisabled }, (compact || quiet) && { fontSize: 15 }]}>{label}</Text>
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

export function Loading({ label }: { label: string }) {
  return <View style={styles.screen} accessibilityLiveRegion="polite"><Backdrop />
    <View style={[styles.screen, styles.centered]}><LynxrGuy size={112} /><Text style={styles.dim}>{label}</Text></View>
  </View>;
}

export function LoadingCard({label}:{label:string}) {
  const reduced=useReducedMotion();
  const { palette } = useAppearance();
  const opacity=useRef(new Animated.Value(1)).current;
  useEffect(()=>{
    if(reduced){opacity.setValue(1);return;}
    const animation=Animated.loop(Animated.sequence([
      Animated.timing(opacity,{toValue:0.4,duration:700,useNativeDriver:true}),
      Animated.timing(opacity,{toValue:1,duration:700,useNativeDriver:true}),
    ]));animation.start();return()=>animation.stop();
  },[opacity,reduced]);
  return <View style={[styles.card, { backgroundColor: palette.surface, boxShadow: palette.shadowCard }]} accessibilityLiveRegion="polite" accessibilityState={{busy:true}}>
    <Text style={styles.dim}>{label}</Text>
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{gap:10,opacity}}>
      {[100,82,60].map(width=><View key={width} style={{height:12,width:`${width}%`,borderRadius:6,backgroundColor:palette.surface2}}/>)}
    </Animated.View>
  </View>;
}

export function ErrorText({ message }: { message: string | null }) {
  return message ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{message}</Text> : null;
}

/** Static symbols avoid decorative motion. Labels belong to their parent control. */
export function Icon({ name, fallback, size = 20, tint }: {
  name: SymbolViewProps['name']; fallback: string; size?: number; tint?: string;
}) {
  const { palette } = useAppearance();
  const colorValue = tint ?? palette.text;
  return Platform.OS === 'ios' ? <SymbolView name={name} size={size} tintColor={colorValue} accessible={false} />
    : <Text accessible={false} style={{ fontSize: size, color: colorValue }}>{fallback}</Text>;
}

/** Rows sit on the page with a hairline between them, not in boxes. */
export function NavigationRow({ label, detail, icon, onPress, disabled = false, own }: {
  label: string; detail?: string; icon: SymbolViewProps['name']; onPress: () => void; disabled?: boolean; own?: boolean;
}) {
  const { palette } = useAppearance();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 58, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: palette.line, opacity: disabled ? 0.45 : pressed ? 0.55 : 1 })}>
    <Icon name={icon} fallback="›" size={21} tint={palette.text} />
    <View style={{ flex: 1, gap: 2 }}><Text own={own} style={[styles.body, { color: palette.text, fontWeight: '500' }]}>{label}</Text>{detail && <Text style={styles.dim}>{detail}</Text>}</View>
    <Icon name="chevron.right" fallback="›" size={13} tint={palette.muted} />
  </Pressable>;
}

export function ToggleRow({ label, detail, value, onValueChange, disabled = false }: {
  label: string; detail?: string; value: boolean; onValueChange: (value: boolean) => void; disabled?: boolean;
}) {
  const { palette } = useAppearance();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 }}>
    <View style={{ flex: 1, gap: 4 }}><Text style={[styles.body, { color: palette.text }]}>{label}</Text>{detail && <Text style={styles.dim}>{detail}</Text>}</View>
    <Switch accessibilityLabel={label} disabled={disabled} value={value} onValueChange={onValueChange} trackColor={{ true: palette.accent }} />
  </View>;
}

/** Children stay mounted so collapsing never discards a form or its pending draft. */
export function Disclosure({ label, detail, children, initialOpen = false }: { label: string; detail?: string; children: ReactNode; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const { palette } = useAppearance();
  return <View style={{ gap: open ? 12 : 0 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1, gap: 4 }}><Text style={[styles.body, { color: palette.text, fontWeight: '600' }]}>{label}</Text>{detail && <Text style={styles.dim}>{detail}</Text>}</View>
      <Icon name={open ? 'chevron.up' : 'chevron.down'} fallback={open ? '⌃' : '⌄'} size={14} tint={palette.muted} />
    </Pressable>
    <View style={!open && { display: 'none' }} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>{children}</View>
  </View>;
}

export function Progress({ value, total, label }: { value: number; total: number; label: string }) {
  const { palette } = useAppearance();
  const percent = total > 0 ? Math.max(0, Math.min(100, value / total * 100)) : 0;
  return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: value }} style={{ height: 6, borderRadius: 3, backgroundColor: palette.surface2, overflow: 'hidden' }}>
    <View style={{ width: `${percent}%`, height: '100%', backgroundColor: palette.accent }} />
  </View>;
}

export function JourneySteps({ steps, current }: { steps: string[]; current: number }) {
  const { palette } = useAppearance();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    {steps.map((step, i) => <View key={step} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {i > 0 && <Icon name="chevron.right" fallback="›" size={10} tint={palette.muted} />}
      <Text accessibilityLabel={`${i + 1}. ${step}${i === current ? ', current step' : ''}`} style={{ fontSize: 14, fontWeight: i === current ? '700' : '400', color: i === current ? palette.text : palette.muted }}>{step}</Text>
    </View>)}
  </View>;
}
