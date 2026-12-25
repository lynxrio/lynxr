export const light = {
  bg: '#FFFFFF',
  text: '#141412',
  muted: '#8A8783',
  card: 'rgba(255,255,255,0.75)', // + shadow 0 2 10 rgba(0,0,0,.05)
  field: '#F1F0EC', // inputs, code boxes
  chip: '#EFEEEA',
  chipText: '#333333',
  tint: 'rgba(20,20,18,0.06)', // secondary buttons, subtle fills
  sheet: '#FFFFFF', // + shadow 0 -10 40 rgba(0,0,0,.12)
  scrim: 'rgba(20,20,18,0.25)', // behind bottom sheets
  dashed: 'rgba(20,20,18,0.25)',
  // brand accents are unchanged
  gum: '#F0569B',
  ember: '#FF5B3A',
  star: '#F4D23C',
  sky: '#79BDFF',
  neonOnLight: '#E043C9', // neon text on white (raw #F87DF1 is too pale)
  ink: '#141412',
};

export const dark: typeof light = {
  ...light,
  bg: light.ink,
  text: light.bg,
  muted: '#ACA9A5',
  card: 'rgba(255,255,255,.06)',
  field: 'rgba(255,255,255,.08)',
  chip: '#2E2D2B',
  chipText: '#DDDDDD',
  tint: 'rgba(255,255,255,.10)',
  sheet: '#1C1C1A',
  scrim: 'rgba(0,0,0,.55)',
  dashed: 'rgba(255,255,255,.35)',
  neonOnLight: '#F87DF1',
};

export const mesh = {
  default: ['#FCFAF4', '#F2FAF5', '#F6F5FC', '#FBF2F7'],
  generating: ['#FDF4F9', '#FCF0F6', '#FAF0FA', '#FDEDF6'],
  script: ['#F7FBF1', '#EDF9F2', '#F2FAF6', '#F0F8F4'],
  recording: ['#F6F5FD', '#F4F2FD', '#F2EEFD', '#F6F2FC'],
  celebration: ['#FFF8E6', '#E8F8F0', '#EFEBFD', '#FDE7EF'],
};
export const fixed = {
  white: light.bg,
  glow: '#F87DF1',
  night: '#282725',
  lens: '#100E0E',
  center: '#655451',
  shadow: 'rgba(20,20,18,.16)',
  prompt: 'rgba(0,0,0,.55)',
  subtle: 'rgba(0,0,0,.05)',
  shade: 'rgba(0,0,0,.12)',
};
export const transparent = 'transparent';
