import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { AccessibilityInfo, ActivityIndicator, Animated, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text as NativeText, TextInput as NativeInput, View, type TextProps, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from './branding';
import { desktop, face, radius, space, type } from './theme';

export const color = {
  ink: desktop.text, dim: desktop.muted, text2: desktop.text2, panel: desktop.flat, bg: desktop.bg,
  edge: desktop.line, bad: desktop.bad, softInk: desktop.surface2, fill: desktop.fill,
  onFill: desktop.onFill, glass: desktop.glass, accent: desktop.accent,
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: space.lg, paddingTop: space.sm, paddingBottom: space.xxl, gap: space.lg, flexGrow: 1 },
  card: { backgroundColor: desktop.surface, borderColor: color.edge, borderWidth: 1, borderRadius: radius.section, padding: space.lg, gap: space.md, boxShadow: desktop.shadowCard },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  grow: { flex: 1, flexBasis: 190 },
  kicker: { color: color.dim, fontSize: type.meta, fontWeight: '600', letterSpacing: 0.2 },
  h1: { color: color.ink, fontSize: type.title, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  h2: { color: color.ink, fontSize: type.section, lineHeight: 28, fontWeight: '600', letterSpacing: -0.3 },
  body: { color: color.ink, fontSize: type.body, lineHeight: 25 },
  dim: { color: color.dim, fontSize: type.detail, lineHeight: 21 },
  error: { color: color.bad, fontSize: 15, lineHeight: 21 },
  input: {
    minHeight: 48, backgroundColor: color.panel, color: color.ink, borderColor: desktop.fieldEdge,
    borderWidth: 1, borderRadius: radius.control, fontSize: 16, fontFamily: face.ui, paddingHorizontal: 14, paddingVertical: 12,
  },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radius.control, paddingHorizontal: 16, paddingVertical: 13, backgroundColor: desktop.action },
  secondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: desktop.line2 },
  buttonText: { color: desktop.onAction, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  centered: { justifyContent: 'center', alignItems: 'center', padding: 22, gap: 12 },
  spread: { gap: 8 },
  wordmark: { color: color.ink, fontSize: 18, fontWeight: '700', letterSpacing: -0.63, textTransform: 'lowercase' },
  pill: { alignSelf: 'flex-start', backgroundColor: color.softInk, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  pillText: { color: color.dim, fontSize: 11, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: color.edge },
  mono: { fontFamily: face.mono, color: color.dim, fontSize: 12 },
});

export function Text({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[{ fontFamily: face.ui, color: color.ink }, style]} />;
}

export function Field({ style, onFocus, onBlur, ...props }: TextInputProps & { ref?: import('react').Ref<import('react').ComponentRef<typeof NativeInput>> }) {
  const [focused, setFocused] = useState(false);
  return <NativeInput placeholderTextColor={color.dim} selectionColor={color.accent} keyboardAppearance={desktop.scheme === 'dark' ? 'dark' : 'light'} {...props}
    onFocus={e => { setFocused(true); onFocus?.(e); }} onBlur={e => { setFocused(false); onBlur?.(e); }}
    style={[styles.input, style, focused && { borderColor: desktop.action }]} />;
}

export function Screen({ children, header, footer, contentStyle, scrollKey }: { children: ReactNode; header?: ReactNode; footer?: ReactNode; contentStyle?: ViewStyle; scrollKey?: string }) {
  const scroll = useRef<import('react').ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { if (scrollKey !== undefined) scroll.current?.scrollTo({y:0,animated:false}); }, [scrollKey]);
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {header}
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={[styles.content, contentStyle]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {children}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function Wordmark() {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <Image source={require('../assets/mark.png')} style={{ width: 32, height: 32 }} accessibilityIgnoresInvertColors accessible={false} />
    <Text style={styles.wordmark}>{brand.name}</Text>
  </View>;
}

export function Button({ label, onPress, secondary, disabled, testID, compact, busy = false, accessibilityLabel }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; testID?: string; compact?: boolean; busy?: boolean; accessibilityLabel?: string;
}) {
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} accessibilityState={{ disabled: disabled||busy, busy }} disabled={disabled||busy}
    onPress={onPress} style={({ pressed }) => [styles.button, {flexDirection:"row",gap:10}, secondary && styles.secondary, compact && { minHeight: 44, padding: 11 },
      !secondary && pressed && { backgroundColor: desktop.actionHover }, (disabled || busy) && { backgroundColor: desktop.disabled }, secondary && pressed && { backgroundColor: color.softInk }]}>
    {busy&&<ActivityIndicator accessible={false} color={secondary?color.text2:desktop.onAction}/> }
    <Text style={[styles.buttonText, secondary && { color: color.text2 }, (disabled || busy) && { color: desktop.onDisabled }, compact && { fontSize: 14 }]}>{label}</Text>
  </Pressable>;
}

export function Back({ onPress, label = 'Back to library', disabled }: { onPress: () => void; label?: string; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 9, opacity: pressed ? 0.5 : 1 })}>
    <Icon name="chevron.left" fallback="‹" size={18} />
    <Text style={{ color: color.dim, fontSize: 15 }}>{label}</Text>
  </Pressable>;
}

export function Loading({ label }: { label: string }) {
  return <View style={[styles.screen, styles.centered]} accessibilityLiveRegion="polite">
    <ActivityIndicator color={color.ink} />
    <Text style={styles.dim}>{label}</Text>
  </View>;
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

/** Native list rows keep navigation distinct from primary actions. */
export function NavigationRow({ label, detail, icon, onPress, disabled = false }: {
  label: string; detail?: string; icon: SymbolViewProps['name']; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 56, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.control, backgroundColor: pressed ? color.softInk : color.panel, opacity: disabled ? 0.5 : 1 })}>
    <Icon name={icon} fallback="›" size={20} tint={color.text2} />
    <View style={{ flex: 1, gap: 3 }}><Text style={styles.body}>{label}</Text>{detail && <Text style={styles.dim}>{detail}</Text>}</View>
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
    <View style={!open && { display: 'none' }} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>{children}</View>
  </View>;
}

export function Progress({ value, total, label }: { value: number; total: number; label: string }) {
  const percent = total > 0 ? Math.max(0, Math.min(100, value / total * 100)) : 0;
  return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: value }} style={{ height: 4, borderRadius: 2, backgroundColor: color.softInk, overflow: 'hidden' }}>
    <View style={{ width: `${percent}%`, height: '100%', backgroundColor: desktop.action }} />
  </View>;
}

export function JourneySteps({ steps, current }: { steps: string[]; current: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    {steps.map((step, i) => <View key={step} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {i > 0 && <Icon name="chevron.right" fallback="›" size={10} tint={color.dim} />}
      <Text accessibilityLabel={`${i + 1}. ${step}${i === current ? ', current step' : ''}`} style={{ fontSize: 13, fontWeight: i === current ? '700' : '400', color: i === current ? desktop.action : color.dim }}>{step}</Text>
    </View>)}
  </View>;
}
export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduced(value); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { active = false; sub.remove(); };
  }, []);
  return reduced;
}
