import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing } from 'react-native';

/** Interface: starts fast, long stop. Spring is only for the guy. */
export const settle = Easing.bezier(0.22, 1, 0.36, 1);
export const spring = Easing.bezier(0.34, 1.56, 0.64, 1);

// Remembered between screens, so a screen that opens later never draws its still version for one frame first.
let known = true;
export function useReducedMotion() {
  const [reduced, setReduced] = useState(known);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { known = value; if (active) setReduced(value); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { known = value; setReduced(value); });
    return () => { active = false; sub.remove(); };
  }, []);
  return reduced;
}
