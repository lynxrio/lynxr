import { Platform, Settings } from 'react-native';

/** The natural filter, as strong as it is on the camera. The editor's slider starts here (StudioRetouch.natural). */
export const natural = 0.65;
const key = 'lynxr.retouch', can = Platform.OS === 'ios';
/** On until they turn it off, and then off until they turn it on. Kept on this phone. */
export const retouchOn = () => !can || Settings.get(key) !== 'off';
export function keepRetouch(on: boolean) { if (can) Settings.set({ [key]: on ? 'on' : 'off' }); }
