import { View } from 'react-native';
import { fixed, light } from './theme';
export function LynxrGuy({
  size = 100,
  mood = 'happy',
}: {
  size?: number;
  mood?: 'happy' | 'sleep' | 'curious' | 'tired';
}) {
  return (
    <View
      accessible={false}
      style={{
        height: size,
        width: size,
        borderRadius: size / 2,
        alignSelf: 'center',
        backgroundColor: fixed.white,
        shadowColor: light.ink,
        shadowOffset: { width: 0, height: size / 14 },
        shadowRadius: size / 5,
        shadowOpacity: 0.16,
      }}
    >
      {[0.31, 0.69].map((x) => (
        <View
          key={x}
          style={{
            position: 'absolute',
            left: (x - 0.14) * size,
            top: size * 0.46,
            width: size * 0.28,
            height: size * 0.08,
          }}
        >
          {(mood === 'happy' ? [-50, 50] : mood === 'tired' ? [-30, 30] : [0]).map((angle, i) => {
            const width = size * (mood === 'happy' ? 0.21 : mood === 'curious' ? 0.12 : 0.28);
            return (
              <View
                key={angle}
                style={{
                  position: 'absolute',
                  backgroundColor: light.ink,
                  width,
                  height: size * (mood === 'curious' ? 0.12 : 0.08),
                  borderRadius: size,
                  left: mood === 'happy' ? size * (i === 0 ? -0.03 : 0.1) : (size * 0.28 - width) / 2,
                  transform: [{ rotate: angle + 'deg' }],
                }}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}
