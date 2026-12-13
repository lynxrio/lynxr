import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { AccessibilityInfo, ActivityIndicator, Animated, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text as NativeText, TextInput as NativeInput, View, type TextProps, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from './branding';
import { desktop, face } from './theme';

export const color = {
  ink: desktop.text, dim: desktop.muted, text2: desktop.text2, panel: desktop.flat, bg: desktop.bg,
  edge: desktop.line, bad: desktop.bad, softInk: desktop.surface2, fill: desktop.fill,
  onFill: desktop.onFill, glass: desktop.glass, accent: desktop.accent,
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, paddingTop: 14, paddingBottom: 24, gap: 14, flexGrow: 1 },
  card: { backgroundColor: desktop.surface, borderColor: color.edge, borderWidth: 1, borderRadius: desktop.cardRadius, padding: 18, gap: 12, boxShadow: desktop.shadowCard },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  grow: { flex: 1, flexBasis: 190 },
  kicker: { color: color.dim, fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'lowercase' },
  h1: { color: color.ink, fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.55, textTransform: 'lowercase' },
  h2: { color: color.ink, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.3 },
  body: { color: color.ink, fontSize: 16, lineHeight: 23 },
  dim: { color: color.dim, fontSize: 14, lineHeight: 20 },
  error: { color: color.bad, fontSize: 15, lineHeight: 21 },
  input: {
    minHeight: 54, backgroundColor: color.panel, color: color.ink, borderColor: desktop.fieldEdge,
    borderWidth: 1, borderRadius: desktop.innerRadius, fontSize: 16, fontFamily: face.ui, paddingHorizontal: 16, paddingVertical: 13,
  },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: desktop.pillRadius, padding: 13, backgroundColor: desktop.action },
  secondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: color.edge },
  buttonText: { color: desktop.onAction, fontSize: 15, fontWeight: '600', textAlign: 'center', textTransform: 'lowercase' },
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
    style={[styles.input, style, focused && { borderColor: color.accent }]} />;
}

export function Screen({ children, header, footer, contentStyle }: { children: ReactNode; header?: ReactNode; footer?: ReactNode; contentStyle?: ViewStyle }) {
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {header}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, contentStyle]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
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
      !secondary && pressed && { backgroundColor: desktop.actionHover }, disabled && { backgroundColor: desktop.disabled }, secondary && pressed && { backgroundColor: color.softInk }]}>
    {busy&&<ActivityIndicator accessible={false} color={secondary?color.text2:desktop.onAction}/> }
    <Text style={[styles.buttonText, secondary && { color: color.text2 }, disabled && { color: desktop.onDisabled }, compact && { fontSize: 13 }]}>{label}</Text>
  </Pressable>;
}

export function Back({ onPress, label = 'Back to library', disabled }: { onPress: () => void; label?: string; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 9, opacity: pressed ? 0.5 : 1 })}>
    <Icon name="chevron.left" fallback="‹" size={18} />
    <Text style={{ color: color.dim, fontSize: 14, textTransform: 'lowercase' }}>{label}</Text>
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
