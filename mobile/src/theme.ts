// Web application tokens, with explicit platform exceptions in the shared receipt.
import tokens from '../../shared/design-tokens.json';
export const desktop = tokens.native;
export const face = { ui: 'AlbertSans', mono: 'IBMPlexMono', monoStrong: 'IBMPlexMonoSemiBold' };

// Native layout exceptions: compact controls, 44pt touch targets, scalable text.
// Palette and font provenance remain shared with the web. See docs/polish/DESIGN.md.
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { control: 12, section: 18, cover: 10 } as const;
export const type = { title: 28, section: 22, body: 17, detail: 15, meta: 13 } as const;
