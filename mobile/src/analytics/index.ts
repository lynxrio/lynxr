import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAnalytics } from './controller';
import { analyticsConfig } from './policy';
import { postHogSink } from './sdk';

export const analytics = createAnalytics(analyticsConfig({
  enabled: process.env.EXPO_PUBLIC_POSTHOG_ENABLED,
  key: process.env.EXPO_PUBLIC_POSTHOG_PROJECT_KEY,
  host: process.env.EXPO_PUBLIC_POSTHOG_HOST,
  localTest: process.env.EXPO_PUBLIC_LOCAL_TEST,
  development: __DEV__,
}), AsyncStorage, postHogSink);
