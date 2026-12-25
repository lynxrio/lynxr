import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { desktop } from './theme';

/** The one background for every normal screen: plain white, so the shadow under lynxr is the only thing on it. */
export const Backdrop = memo(function Backdrop() {
  return <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: desktop.bg }]} />;
});

const slices = 8, slice = 2;
/** The same white again, over the first few points under the clock, thinner and thinner: whatever scrolls up there melts into it. */
export const TopFade = memo(function TopFade({ top }: { top: number }) {
  return <View pointerEvents="none" accessible={false} style={{ position: 'absolute', left: 0, right: 0, top }}>
    {Array.from({ length: slices }, (_, i) => <View key={i} style={{ height: slice, opacity: 1 - (i + 0.5) / slices, backgroundColor: desktop.bg }} />)}
  </View>;
});
