import { View } from 'react-native';
import { desktop } from '../theme';
/** The library, everywhere it appears: one card in front, two fanned out behind it. Filled in when it is where you are. */
export function Cards({ scale = 1, tint = desktop.bg, filled = false }: { scale?: number; tint?: string; filled?: boolean }) {
  const card = { position: 'absolute', width: 14, height: 19, borderRadius: 4, borderWidth: 1.8, borderColor: tint, backgroundColor: filled ? tint : undefined } as const;
  return <View accessible={false} style={{ width: 38 * scale, height: 28 * scale, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ width: 38, height: 28, alignItems: 'center', justifyContent: 'center', transform: [{ scale }] }}>
      <View style={[card, { opacity: filled ? 0.62 : 1, transform: [{ translateX: -11.5 }, { translateY: 1 }, { rotate: '-14deg' }] }]} />
      <View style={[card, { opacity: filled ? 0.62 : 1, transform: [{ translateX: 11.5 }, { translateY: 1 }, { rotate: '14deg' }] }]} />
      <View style={[card, { width: 15, height: 22 }]} />
    </View>
  </View>;
}
