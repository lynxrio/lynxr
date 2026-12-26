import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useVideoPlayer } from 'expo-video';
import { color, Group, Icon, styles, Text } from '../ui';
import { alone } from './alone';
import { useFront } from './front';
import { sfxPack, type BundledSfx } from './sfx-pack';

function Playing({ source, over, failed }: { source: number; over: () => void; failed: () => void }) {
  const player = useVideoPlayer(source, p => { p.loop = false; p.play(); });
  const front = useFront();
  useEffect(() => {
    const end = player.addListener('playToEnd', over);
    const bad = player.addListener('statusChange', e => { if (e.status === 'error') failed(); });
    return () => { end.remove(); bad.remove(); };
  }, [player]);
  useEffect(() => { if (!front) over(); }, [front]);
  useEffect(() => alone(over), []);
  return null;
}

/** Playable list of the 42 bundled SFX clips in the 4th folder. */
export function SfxPackList() {
  const [active, setActive] = useState<BundledSfx | null>(null);
  const [badId, setBadId] = useState<string | null>(null);
  const toggle = (item: BundledSfx) => {
    setBadId(null);
    setActive(prev => (prev?.id === item.id ? null : item));
  };
  return (
    <>
      <Group>
        {sfxPack.map(item => {
          const playing = active?.id === item.id;
          return (
            <View
              key={item.id}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: color.edge }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${playing ? 'Stop' : 'Play'} ${item.title}`}
                onPress={() => toggle(item)}
                style={({ pressed }) => ({
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: color.softInk,
                  opacity: pressed ? 0.55 : 1,
                })}
              >
                <Icon name={playing ? 'pause.fill' : 'play.fill'} fallback={playing ? '❚❚' : '▶'} size={16} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.title}
                accessibilityHint="Plays sound effect"
                onPress={() => toggle(item)}
                style={({ pressed }) => ({ flex: 1, minHeight: 58, justifyContent: 'center', gap: 2, paddingVertical: 10, opacity: pressed ? 0.55 : 1 })}
              >
                <Text own numberOfLines={1} style={[styles.body, { fontWeight: '500' }]}>{item.title}</Text>
                <Text own numberOfLines={1} style={[styles.mono, badId === item.id && { color: color.bad }]}>
                  {badId === item.id ? 'couldn’t play this clip' : item.file}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </Group>
      {active && (
        <Playing
          key={active.id}
          source={active.source}
          over={() => setActive(null)}
          failed={() => { setBadId(active.id); setActive(null); }}
        />
      )}
    </>
  );
}
