/** Light, dark, or whichever the phone is on. */
export type LookChoice = 'auto' | 'light' | 'dark';
/** Whatever was saved, or nothing yet: anything unknown follows the phone. */
export const lookChoice = (saved: unknown): LookChoice => saved === 'light' || saved === 'dark' ? saved : 'auto';
