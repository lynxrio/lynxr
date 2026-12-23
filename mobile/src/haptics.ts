import { studioNative } from '../modules/lynxr-studio';

/**
 * Touch feedback is an effect, not a click sound: it marks a moment or rewards one. Ordinary taps stay silent.
 * tick: a choice moved · tap: a beat lands · hit: a big moment · success: it worked · reward: a real win, builds up.
 * iOS already respects the person's own System Haptics setting.
 */
export type Haptic = 'tick' | 'tap' | 'hit' | 'success' | 'reward';
export function haptic(kind: Haptic) {
  // An app build without the native half simply stays quiet.
  try { void studioNative?.haptic?.(kind)?.catch?.(() => {}); } catch { /* feedback is never worth an error */ }
}
