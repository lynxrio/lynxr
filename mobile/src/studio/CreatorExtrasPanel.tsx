import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text, styles } from '../ui';
import type { ReactionOverlay } from './model';

export type SfxCategory = 'all' | 'punch' | 'transition' | 'reaction' | 'ui';

const SFX_CATEGORIES: { id: SfxCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'punch', label: 'Punch' },
  { id: 'transition', label: 'Transition' },
  { id: 'reaction', label: 'Reaction' },
  { id: 'ui', label: 'UI' },
];

const PLACEMENT_PRESETS: { id: string; label: string; x: number; y: number; width: number }[] = [
  { id: 'top_right', label: 'Top right', x: 0.78, y: 0.78, width: 0.34 },
  { id: 'center', label: 'Center', x: 0.5, y: 0.52, width: 0.44 },
  { id: 'bottom_left', label: 'Bottom left', x: 0.24, y: 0.28, width: 0.34 },
];

/**
 * In-editor panel for local GIF/meme overlays, rights-safe SFX cues,
 * and honest multi-snapshot sound trend status.
 * Never fabricates live search results or global platform trend charts.
 */
export function CreatorExtrasPanel({
  disabled,
  overlays = [],
  onRemoveOverlay,
}: {
  disabled: boolean;
  overlays?: ReactionOverlay[];
  onRemoveOverlay?: (index: number) => void;
}) {
  const [sfxCategory, setSfxCategory] = useState<SfxCategory>('all');
  const [placement, setPlacement] = useState<string>('top_right');

  return (
    <View style={{ gap: 12, paddingTop: 6 }}>
      <Text style={styles.kicker}>Memes &amp; GIF overlays</Text>
      <Text style={styles.dim}>
        Local GIF, PNG, and JPEG overlays composite directly into your 1080×1920 export. Connect a Giphy or Klipy key to enable live search.
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {PLACEMENT_PRESETS.map(p => {
          const active = placement === p.id;
          return (
            <Pressable
              key={p.id}
              disabled={disabled}
              onPress={() => setPlacement(p.id)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? '#141412' : '#DDD5CA',
                backgroundColor: active ? '#141412' : '#FAF7F2',
                opacity: disabled ? 0.5 : 1,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FAF7F2' : '#141412' }}>{p.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {overlays.length > 0 ? (
        <View style={{ gap: 6 }}>
          {overlays.map((ov, i) => (
            <View
              key={`${ov.file}-${i}`}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#FFFFFF',
                borderRadius: 12,
                borderWidth: 1,
                borderColor: '#E8E0D4',
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 13, color: '#141412', fontWeight: '600' }}>
                {ov.file.split('/').pop()} · {ov.start.toFixed(1)}–{ov.end.toFixed(1)}s
              </Text>
              {onRemoveOverlay && (
                <Pressable disabled={disabled} onPress={() => onRemoveOverlay(i)}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#D94B2B' }}>Remove</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.dim}>No reaction overlays attached to this take yet.</Text>
      )}

      <Text style={[styles.kicker, { marginTop: 4 }]}>Soundboard (SFX)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SFX_CATEGORIES.map(cat => {
          const active = sfxCategory === cat.id;
          return (
            <Pressable
              key={cat.id}
              disabled={disabled}
              onPress={() => setSfxCategory(cat.id)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? '#141412' : '#DDD5CA',
                backgroundColor: active ? '#141412' : '#FAF7F2',
                opacity: disabled ? 0.5 : 1,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FAF7F2' : '#141412' }}>{cat.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={styles.dim}>
        Import your own cleared MP3/M4A/WAV in Audio Mix, or populate rights-safe CC0 SFX in lynxr_sfx_assets.
      </Text>

      <Text style={[styles.kicker, { marginTop: 4 }]}>Sound trends (Instagram &amp; TikTok)</Text>
      <Text style={styles.dim}>
        Official Meta and TikTok APIs do not publish global trending sound charts. Lynxr ranks acceleration from repeated permitted snapshots once ≥2 observations exist within 72 hours.
      </Text>
    </View>
  );
}
