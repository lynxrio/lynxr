// Native look tokens. The app follows the landing page (owner's vibe guide, 2026-12-22);
// platform exceptions to the web application are listed in the shared receipt.
import tokens from '../../shared/design-tokens.json';
import { adapt } from './adapt';
/** At night: warm near-black, cards a step lighter, and the one button turns light. What isn't here stays as it is in both: the brand's colors, the camera and lynxr. */
export const night = {
  bg: '#151413', surface: '#232220', surface2: '#35332f', flat: '#262523', glass: '#232220', glassSolid: '#1c1b1a',
  text: '#fffdfb', text2: '#d8d4ce', muted: '#aaa59e', line: 'rgba(255, 253, 251, .1)', line2: 'rgba(255, 253, 251, .13)', glassEdge: 'rgba(255, 253, 251, .1)',
  fill: '#fffdfb', onFill: '#141412', action: '#fffdfb', onAction: '#141412', actionHover: '#e6e4de', disabled: '#3a3835', onDisabled: '#a8a39b',
  bad: '#ff9a86', scrim: 'rgba(0, 0, 0, .6)',
} as const;
/** The colors as they are by day, for what sits on the brand's pink or on a picture, which don't change. */
export const day = tokens.native;
export const desktop: typeof day = { ...day, ...Object.fromEntries(Object.entries(night).map(([name, dark]) => [name, adapt(day[name as keyof typeof night], dark)])) };
/** Quiet voice is the system font (undefined). Loud is for a few big words; wordmark is the logo only. */
export const face = { ui: undefined, loud: 'ArchivoBlack', wordmark: 'AlbertSans' };

// Native layout: 44pt touch targets, scalable text.
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const margin = 22;
export const radius = { control: 18, section: 24, cover: 14 } as const;
export const type = { title: 32, section: 21, body: 17, detail: 15, meta: 14 } as const;
export const beatColors = [desktop.gum, desktop.ember, desktop.star, desktop.sky] as const;
