import { DesignPreview } from '../src/preview/DesignPreview';
import { Text } from '../src/ui';
import { Stack, useSegments } from 'expo-router';
import { useState, useEffect, useSyncExternalStore } from 'react';
import { analytics } from '../src/analytics';
import { screenName } from '../src/analytics/policy';
import { StatusBar } from 'expo-status-bar';

import { useFonts } from 'expo-font';
import { AppearanceProvider, useAppearance } from '../src/appearance';
import { AuthProvider, useSession } from '../src/auth';
import { client, storage } from '../src/native-client';
import { Loading, Screen, styles } from '../src/ui';

function Routes() {
  const session = useSession();
  const segments = useSegments();
  const { isDark, palette } = useAppearance();
  const screen = screenName(segments);
  const owner = session?.user.id;
  const { enabled } = useSyncExternalStore(analytics.subscribe, analytics.getState, analytics.getState);
  useEffect(() => {
    if (owner && screen && enabled) analytics.capture(owner, { event: 'mobile_screen_viewed', screen });
  }, [owner, screen, enabled]);
  const barStyle = isDark ? 'light' : 'dark';
  return <><StatusBar style={barStyle}/><Stack screenOptions={{ headerShown: false, statusBarStyle: barStyle, contentStyle: { backgroundColor: palette.bg } }}>
    <Stack.Screen name="auth/callback" />
    <Stack.Protected guard={!session}>
      <Stack.Screen name="sign-in" />
    </Stack.Protected>
    <Stack.Protected guard={!!session}>
      <Stack.Screen name="(creator)" />
    </Stack.Protected>
  </Stack></>;
}

export default function RootLayout() {
  const [preview, setPreview] = useState(process.env.EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW === '1');
  if (__DEV__ && preview) return <AppearanceProvider storage={storage}><DesignPreview exit={() => setPreview(false)} /></AppearanceProvider>;
  return <AppearanceProvider storage={storage}><ProductLayout /></AppearanceProvider>;
}

function ProductLayout() {
  const { isDark } = useAppearance();
  const [fonts, fontError] = useFonts({
    AlbertSans: require('../assets/fonts/AlbertSans.ttf'),
    ArchivoBlack: require('../assets/fonts/ArchivoBlack.ttf'),
    Anton: require('../assets/fonts/Anton.ttf'),
  });
  if (!fonts) return <><StatusBar style={isDark ? 'light' : 'dark'} />{fontError
    ? <Screen><Text style={styles.error}>That didn’t load. Close lynxr and open it again.</Text></Screen>
    : <Loading label="Opening lynxr…" />}</>;
  return <>
    {client ? <AuthProvider loading={<Loading label="Opening lynxr…" />}><Routes /></AuthProvider>
      : <Screen>
        <Text accessibilityRole="header" style={styles.h1}>lynxr</Text>
        <Text style={styles.body}>This version isn’t set up yet.</Text>
      </Screen>}
  </>;
}
