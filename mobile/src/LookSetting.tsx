import { useState } from 'react';
import { Appearance, Platform, Pressable, Settings, View } from 'react-native';
import { haptic } from './haptics';
import { lookChoice, type LookChoice } from './look-choice';
import { color, Text } from './ui';

const key = 'lynxr.look';
const choices = [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']] as const;
// Only iOS swaps the colors by itself (adapt.ts), so only there is there something to choose.
const can = Platform.OS === 'ios';
const saved = (): LookChoice => can ? lookChoice(Settings.get(key)) : 'auto';
/** Kept in the phone's own settings, which can be read at once, so the first picture is already right. */
export function startLook() { const look = saved(); if (look !== 'auto') Appearance.setColorScheme(look); }

/** On this phone, for everyone who signs in on it. */
export function LookSetting() {
  const [look, setLook] = useState(saved);
  if (!can) return null;
  const choose = (next: LookChoice) => { if (next === look) return; haptic('tick'); setLook(next); Settings.set({ [key]: next }); Appearance.setColorScheme(next === 'auto' ? 'unspecified' : next); };
  return <View style={{ gap: 10 }}>
    <Text style={{ color: color.ink, fontSize: 17, fontWeight: '500' }}>Light or dark</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel="Light or dark" style={{ flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: color.softInk }}>
      {choices.map(([id, label]) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: id === look }} onPress={() => choose(id)}
        style={({ pressed }) => ({ flex: id === 'auto' ? 1.35 : 1, minHeight: 44, paddingHorizontal: 6, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: id === look ? color.fill : 'transparent', opacity: pressed ? 0.55 : 1 })}>
        <Text style={{ color: id === look ? color.onFill : color.ink, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
      </Pressable>)}
    </View>
  </View>;
}
