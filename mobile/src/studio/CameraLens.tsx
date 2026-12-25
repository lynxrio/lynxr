import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Animated, StyleSheet, type GestureResponderEvent } from 'react-native';
import { StudioCamera } from '../../modules/lynxr-studio';
import { useHold } from '../redesign/stay';
import { apart, closest, furthest, isDouble, isTap, pinched, zoomLabel, type Tap } from './lens';
import { Text } from '../ui';
import { desktop } from '../theme';

/** The zoom lives here, away from the screen around it, so a pinch redraws only the picture. */
export class Zoom {
  value = 1;
  /** As far as the camera in use goes: its wide lens, and past its longest one. */
  near = closest; far = furthest;
  private heard = new Set<(zoom: number) => void>();
  set(zoom: number) { if (zoom === this.value) return; this.value = zoom; this.heard.forEach(f => f(zoom)); }
  listen(f: (zoom: number) => void) { this.heard.add(f); return () => { this.heard.delete(f); }; }
}
export function useZoom() { return useRef<Zoom>(null).current ??= new Zoom(); }
function useValue(zoom: Zoom) {
  const [value, setValue] = useState(zoom.value);
  useEffect(() => { setValue(zoom.value); return zoom.listen(setValue); }, [zoom]);
  return value;
}
export function Lens({ zoom, ...camera }: Omit<ComponentProps<typeof StudioCamera>, 'zoom'> & { zoom: Zoom }) {
  return <StudioCamera {...camera} zoom={useValue(zoom)} onState={e => {
    const { state, nearest, furthest: most } = e.nativeEvent;
    if (state === 'ready') { zoom.near = nearest && nearest > 0 ? nearest : closest; zoom.far = most && most > 0 ? most : furthest; }
    camera.onState(e);
  }}/>;
}
/** How close it is, while they pinch and for a moment after. */
export function ZoomLabel({ zoom }: { zoom: Zoom }) {
  const value = useValue(zoom), shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const stop = zoom.listen(() => {
      shown.stopAnimation(); shown.setValue(1); clearTimeout(timer);
      timer = setTimeout(() => Animated.timing(shown, { toValue: 0, duration: 200, useNativeDriver: true }).start(), 900);
    });
    return () => { stop(); clearTimeout(timer); };
  }, [zoom, shown]);
  return <Animated.View pointerEvents="none" style={[s.label, { opacity: shown }]}><Text style={s.text}>{zoomLabel(value)}</Text></Animated.View>;
}
/** Two fingers zoom, two taps flip. It listens to the whole picture, so it works over the words too. */
export function useCameraTouch(zoom: Zoom, flip: () => void) {
  const now = useRef(flip); now.current = flip;
  const [pinching, setPinching] = useState(false);
  // Two fingers on the camera never drag the page away.
  useHold(pinching);
  const pinch = useRef<{ from: number; start: number } | null>(null), down = useRef<Tap | null>(null), last = useRef<Tap | null>(null);
  const spot = (e: GestureResponderEvent): Tap => ({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, at: Date.now() });
  const gap = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    return a && b ? apart({ x: a.pageX, y: a.pageY }, { x: b.pageX, y: b.pageY }) : 0;
  };
  const end = () => { pinch.current = null; setPinching(false); };
  const touches = useRef({
    onTouchStart: (e: GestureResponderEvent) => {
      if (e.nativeEvent.touches.length === 1) { down.current = spot(e); return; }
      down.current = last.current = null;
      if (e.nativeEvent.touches.length === 2) { pinch.current = { from: zoom.value, start: gap(e) }; setPinching(true); } else end();
    },
    onTouchMove: (e: GestureResponderEvent) => {
      if (pinch.current && e.nativeEvent.touches.length === 2) zoom.set(pinched(pinch.current.from, pinch.current.start, gap(e), zoom.near, zoom.far));
    },
    onTouchEnd: (e: GestureResponderEvent) => {
      if (pinch.current) { if (e.nativeEvent.touches.length < 2) end(); return; }
      const from = down.current, up = spot(e); down.current = null;
      if (!from || !isTap(from, up)) { last.current = null; return; }
      if (isDouble(last.current, up)) { last.current = null; now.current(); } else last.current = up;
    },
    onTouchCancel: () => { down.current = last.current = null; end(); },
  }).current;
  return { touches, pinching };
}
/** For a button on top of the picture: its taps are its own. */
export const ownTouch = { onTouchStart: (e: GestureResponderEvent) => e.stopPropagation() };
const s = StyleSheet.create({
  label: { alignSelf: 'center', minWidth: 52, minHeight: 32, borderRadius: 16, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20, 20, 18, 0.7)' },
  text: { color: desktop.onCamera, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
