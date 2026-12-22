import { DesignPreview } from '../src/preview/DesignPreview';
import { Text } from '../src/ui';
import { Stack, useSegments } from 'expo-router';
import { useState, useEffect, useSyncExternalStore } from 'react';
import { analytics } from '../src/analytics';
import { screenName } from '../src/analytics/policy';
import { StatusBar } from 'expo-status-bar';

import { useFonts } from 'expo-font';
import { AuthProvider, useSession } from '../src/auth';
import { client } from '../src/native-client';
import { color, Loading, Screen, styles } from '../src/ui';

function Routes() {
  const session = useSession();
  const segments = useSegments();
  const screen = screenName(segments);
  const owner = session?.user.id;
  const { enabled } = useSyncExternalStore(analytics.subscribe, analytics.getState, analytics.getState);
  useEffect(() => {
    if (owner && screen && enabled) analytics.capture(owner, { event: 'mobile_screen_viewed', screen });
  }, [owner, screen, enabled]);
  const routeParts:readonly string[]=segments;
  const lightRoute = ['sign-in','onboarding','connections','inbox'].some(route=>routeParts.includes(route)) || routeParts[0]==='(creator)' && (routeParts.length===1 || routeParts[1]==='index');
  return <><StatusBar style={lightRoute?'dark':'light'}/><Stack screenOptions={{ headerShown: false, statusBarStyle:lightRoute?'dark':'light', contentStyle: { backgroundColor: color.bg } }}>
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
  if (__DEV__ && preview) return <DesignPreview exit={() => setPreview(false)} />;
  return <ProductLayout />;
}

function ProductLayout() {
  const [fonts, fontError] = useFonts({
    AlbertSans: require('../assets/fonts/AlbertSans.ttf'),
    Anton: require('../assets/fonts/Anton.ttf'),
    IBMPlexMono: require('../assets/fonts/IBMPlexMono-Regular.ttf'),
    IBMPlexMonoSemiBold: require('../assets/fonts/IBMPlexMono-SemiBold.ttf'),
  });
  if (!fonts) return <><StatusBar style="light" />{fontError
    ? <Screen><Text style={styles.error}>Couldn’t load the interface. Close and reopen Lynxr.</Text></Screen>
    : <Loading label="Opening lynxr…" />}</>;
  return <>
    {client ? <AuthProvider loading={<Loading label="Opening lynxr…" />}><Routes /></AuthProvider>
      : <Screen>
        <Text accessibilityRole="header" style={styles.h1}>lynxr</Text>
        <Text style={styles.body}>This build hasn’t been connected to a Lynxr environment.</Text>
      </Screen>}
  </>;
}
