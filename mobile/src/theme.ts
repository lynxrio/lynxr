// Native look tokens. The app follows the landing page (owner's vibe guide, 2026-12-22);
// platform exceptions to the web application are listed in the shared receipt.
import tokens from '../../shared/design-tokens.json';
export const desktop = tokens.native;
/** Quiet voice is the system font (undefined). Loud is for a few big words; wordmark is the logo only. */
export const face = { ui: undefined, loud: 'ArchivoBlack', wordmark: 'AlbertSans' };

// Native layout: 44pt touch targets, scalable text.
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const margin = 22;
export const radius = { control: 18, section: 24, cover: 14 } as const;
export const type = { title: 32, section: 21, body: 17, detail: 15, meta: 14 } as const;
export const beatColors = [desktop.gum, desktop.ember, desktop.star, desktop.sky] as const;
