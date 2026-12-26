import { DesignPreview } from '../src/preview/DesignPreview';
import { Text } from '../src/ui';
import { Stack, useSegments } from 'expo-router';
import { useState, useEffect, useSyncExternalStore } from 'react';
import { analytics } from '../src/analytics';
import { screenName } from '../src/analytics/policy';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { Opening } from '../src/redesign/Opening';
import { skipIntro } from '../src/onboarding/Welcome';
import { cheer } from '../src/cheer';
import { setPage } from '../src/redesign/pages';
import { useClock } from '../src/clock';
import { startLook } from '../src/LookSetting';
import { startErrorTracking } from '../src/error-tracking';

import { useFonts } from 'expo-font';
import { AuthProvider, useSession } from '../src/auth';
import { client } from '../src/native-client';
import { color, Loading, Screen, styles } from '../src/ui';

startLook();
startErrorTracking();

function Routes() {
  const session = useSession();
  const segments = useSegments();
  const screen = screenName(segments);
  const owner = session?.user.id;
  const [cheered, setCheered] = useState<string | undefined>();
  const inside = !!owner && (!cheer.on || cheered === owner);
  useEffect(() => {
    if (!owner || !cheer.on) return;
    const timer = setTimeout(() => { cheer.on = false; setCheered(owner); }, cheer.ms);
    return () => clearTimeout(timer);
  }, [owner]);
  // Home is where the next person starts, whichever page the last one signed out from.
  useEffect(() => { if (owner) skipIntro(); else setPage('home'); }, [owner]);
  const { enabled } = useSyncExternalStore(analytics.subscribe, analytics.getState, analytics.getState);
  useEffect(() => {
    if (owner && screen && enabled) analytics.capture(owner, { event: 'mobile_screen_viewed', screen });
  }, [owner, screen, enabled]);
  // Every normal screen follows the phone, or the look picked in settings, which the phone's own bar knows nothing about.
  // The recorder sets its own light text over the camera.
  const top = useClock();
  return <><StatusBar style={top}/><Stack screenOptions={{ headerShown: false, statusBarStyle: top, contentStyle: { backgroundColor: color.bg } }}>
    <Stack.Screen name="auth/callback" />
    <Stack.Protected guard={!inside}>
      <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
    </Stack.Protected>
    <Stack.Protected guard={inside}>
      <Stack.Screen name="(creator)" options={{ animation: 'fade' }} />
    </Stack.Protected>
  </Stack></>;
}

export default function RootLayout() {
  const [preview, setPreview] = useState(process.env.EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW === '1');
  if (__DEV__ && preview) return <DesignPreview exit={() => setPreview(false)} />;
  return <ProductLayout />;
}

function ProductLayout() {
  return <View style={{flex:1}}><Product /><Opening /></View>;
}

function Product() {
  const [fonts, fontError] = useFonts({
    AlbertSans: require('../assets/fonts/AlbertSans.ttf'),
    ArchivoBlack: require('../assets/fonts/ArchivoBlack.ttf'),
    Anton: require('../assets/fonts/Anton.ttf'),
    LynxrBlock: require('../assets/fonts/LynxrBlock.ttf'),
  });
  if (!fonts) return <><StatusBar style="auto" />{fontError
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
