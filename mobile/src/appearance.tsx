import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text as NativeText, useColorScheme, View } from 'react-native';
import tokens from '../../shared/design-tokens.json';

export type AppearanceMode = 'system' | 'light' | 'dark';
export type NativePalette = typeof tokens.native;

const STORAGE_KEY = 'lynxr.appearance.mode.v1';

type StorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

let memoryMode: AppearanceMode = 'system';

type AppearanceContextValue = {
  mode: AppearanceMode;
  resolved: 'light' | 'dark';
  isDark: boolean;
  palette: NativePalette;
  setMode: (next: AppearanceMode) => void;
};

const AppearanceContext = createContext<AppearanceContextValue>({
  mode: 'system',
  resolved: 'light',
  isDark: false,
  palette: tokens.native,
  setMode: () => {},
});

export function AppearanceProvider({ children, storage }: { children: ReactNode; storage?: StorageLike }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<AppearanceMode>(memoryMode);

  useEffect(() => {
    if (!storage) return;
    let active = true;
    void storage.getItem(STORAGE_KEY).then(raw => {
      if (!active) return;
      if (raw === 'system' || raw === 'light' || raw === 'dark') {
        memoryMode = raw;
        setModeState(raw);
      }
    }).catch(() => { /* ignore unavailable storage */ });
    return () => { active = false; };
  }, [storage]);

  const setMode = useCallback((next: AppearanceMode) => {
    memoryMode = next;
    setModeState(next);
    if (storage) {
      void storage.setItem(STORAGE_KEY, next).catch(() => { /* ignore unavailable storage */ });
    }
  }, [storage]);

  const resolved: 'light' | 'dark' = mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;
  const isDark = resolved === 'dark';
  const palette = (isDark ? tokens.nativeDark : tokens.native) as NativePalette;

  const value = useMemo<AppearanceContextValue>(
    () => ({ mode, resolved, isDark, palette, setMode }),
    [mode, resolved, isDark, palette, setMode],
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  return useContext(AppearanceContext);
}

const OPTIONS: { id: AppearanceMode; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export function AppearancePicker() {
  const { mode, palette, setMode } = useAppearance();
  return (
    <View style={{ gap: 10 }}>
      <NativeText style={{ color: palette.muted, fontSize: 14, fontWeight: '600', textTransform: 'lowercase' }}>
        appearance
      </NativeText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {OPTIONS.map(opt => {
          const selected = mode === opt.id;
          return (
            <Pressable
              key={opt.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setMode(opt.id)}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 44,
                borderRadius: 999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? palette.fill : palette.surface2,
                borderWidth: 1,
                borderColor: selected ? palette.fill : palette.line,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <NativeText style={{ fontSize: 15, fontWeight: '700', color: selected ? palette.onFill : palette.text }}>
                {opt.label}
              </NativeText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
