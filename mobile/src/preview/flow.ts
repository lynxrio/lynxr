export const screens = [
  'Ready',
  'Creating',
  'Content',
  'Replaced',
  'By',
  'Scrolling',
  'Blank pages',
  'Remember',
  'Spark',
  'Less scroll',
  'Less guess',
  'Email',
  'Code',
  'Name',
  'Hello',
  'Niche',
  'Goal',
  'Brand',
  'Drag',
  'Dropped',
  'Beats',
  'Practice',
  'Day one',
  'New video',
  'Reference',
  'Watching',
  'Hook',
  'Writing',
  'Script',
  'Three',
  'Two',
  'One',
  'Record hook',
  'Choose take',
  'Next scene',
  'Record scene',
  'All filmed',
  'Edit',
  'Destinations',
  'Posted',
  'Notifications',
  'Videos',
  'Profile',
  'Limit',
] as const;

export const beats = [
  ['hook', 'i was today years old when i found out…'],
  ['problem', 'show the dry patch under the light'],
  ['product', '“this is the only thing that worked”'],
  ['payoff', 'before / after wipe, smile'],
] as const;
export const destinations = ['tiktok', 'instagram reels', 'youtube shorts'];
export const isCamera = (n: number) => [22, 30, 31, 32, 33, 35, 36].includes(n);
export const isPink = (n: number) => [10, 11, 23].includes(n);
export const delayFor = (n: number) => {
  if (n >= 2 && n <= 9) return 1000;
  if (n >= 30 && n <= 32) return 1000;
  if (n >= 26 && n <= 28) return 1450;
  return ({ 10: 3400, 15: 2400, 20: 1900, 35: 2800, 37: 2100 } as Record<number, number>)[n] ?? 0;
};
export function toggle(items: string[], value: string, limit = Infinity) {
  if (items.includes(value)) return items.filter((v) => v !== value);
  return items.length < limit ? [...items, value] : items;
}
export function stopTake(page: number, scene: number) {
  if (page === 33) return { page: 34, scene: 0 };
  return scene < 3 ? { page: 36, scene: 3 } : { page: 37, scene: 0 };
}
