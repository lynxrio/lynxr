/** What two fingers and two taps mean on the camera. Kept apart from the screen so it can be tested. */
export type Point = { x: number; y: number };
/** Until the camera says how far it goes. */
export const closest = 1, furthest = 8;
export const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** The zoom the picture had when the fingers landed, times how far they have moved apart since. */
export function pinched(from: number, start: number, now: number, near = closest, far = furthest) {
  if (!(start > 0) || !Number.isFinite(now)) return from;
  return Math.min(far, Math.max(near, from * now / start));
}
export const zoomLabel = (zoom: number) => `${(Math.round(zoom * 10) / 10).toFixed(1).replace('.0', '')}×`;
export type Tap = Point & { at: number };
/** A finger that came down and went up again without staying or wandering. */
export const isTap = (down: Tap, up: Tap) => up.at - down.at < 260 && apart(down, up) < 14;
/** Two of those, close together in time and place. */
export const isDouble = (first: Tap | null, second: Tap) => !!first && second.at - first.at < 340 && apart(first, second) < 60;
