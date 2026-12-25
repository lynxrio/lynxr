import { memo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useAppearance } from './appearance';

// Eight eased steps: a plain two-stop fade shows a visible edge.
const fade = [[1, 0], [0.74, 19], [0.54, 34], [0.38, 47], [0.24, 59], [0.13, 71], [0.05, 84], [0, 100]] as const;
const glow = (rgb: string, size: number, at: string) =>
  `radial-gradient(circle ${size}px at ${at}, ${fade.map(([alpha, stop]) => `rgba(${rgb}, ${alpha}) ${stop}%`).join(', ')})`;

/** The one background for every normal screen. It stays still while content scrolls over it. */
export const Backdrop = memo(function Backdrop() {
  const { width, height } = useWindowDimensions();
  const { palette, isDark } = useAppearance();
  const size = Math.round(Math.max(width, height) * 0.7);
  return <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, {
    backgroundColor: palette.bg,
    backgroundImage: [
      `radial-gradient(ellipse 80% 75% at 50% 50%, rgba(${palette.edgeTint}, 0) 62%, rgba(${palette.edgeTint}, ${isDark ? '.55' : '.7'}) 130%)`,
      glow(palette.glowCream, size, '0% 0%'),
      glow(palette.glowPink, size, '100% 100%'),
    ].join(', '),
  }]} />;
});
