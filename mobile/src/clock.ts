import { useColorScheme } from 'react-native';
/** The color of the clock over a normal page. The phone's own 'auto' only knows the phone's look, not one picked in settings. */
export const useClock = () => useColorScheme() === 'dark' ? 'light' as const : 'dark' as const;
