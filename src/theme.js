// ─── Palette tema admin (chiaro / scuro) ──────────────────────────────────────
// Token di colore usati dalle schermate admin (shell, agenda, calendario).
// L'oro resta l'accento del brand in entrambi i temi (più scuro su sfondo chiaro
// per garantire contrasto/leggibilità).

const DARK = {
  mode: 'dark',
  bg0: '#0A0A0A',          // sfondo più profondo (topbar, header)
  bg1: '#0F0F0F',          // pannelli
  bg2: '#141414',          // card / modali
  surface: 'rgba(255,255,255,0.05)',
  surfaceStrong: 'rgba(255,255,255,0.09)',
  border: 'rgba(255,255,255,0.08)',
  gridLine: 'rgba(255,255,255,0.06)',
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255,255,255,0.6)',
  textMuted: 'rgba(255,255,255,0.32)',
  gold: '#C9A84C',
  goldSoft: 'rgba(201,168,76,0.14)',
  goldBorder: 'rgba(201,168,76,0.35)',
  cardBg: 'rgba(255,255,255,0.07)',
  isDark: true,
};

const LIGHT = {
  mode: 'light',
  bg0: '#ECEAE5',
  bg1: '#F6F5F2',
  bg2: '#FFFFFF',
  surface: 'rgba(0,0,0,0.04)',
  surfaceStrong: 'rgba(0,0,0,0.07)',
  border: 'rgba(0,0,0,0.10)',
  gridLine: 'rgba(0,0,0,0.07)',
  textPrimary: '#1A1A1A',
  textSecondary: 'rgba(0,0,0,0.58)',
  textMuted: 'rgba(0,0,0,0.40)',
  gold: '#A87C30',
  goldSoft: 'rgba(168,124,48,0.14)',
  goldBorder: 'rgba(168,124,48,0.45)',
  cardBg: '#FFFFFF',
  isDark: false,
};

export function getPalette(mode) {
  return mode === 'light' ? LIGHT : DARK;
}

// ─── Design tokens centralizzati (UX refactor — Fase 1) ───────────────────────
// Token statici del tema scuro brand, usati dai nuovi componenti UI condivisi.
export const colors = {
  brand:    '#C9A84C',
  brandDark:'#A87C30',
  bg:       '#0A0A0A',
  surface1: '#0F0F0F',
  surface2: 'rgba(255,255,255,0.05)',
  surface3: 'rgba(255,255,255,0.08)',
  success:  '#2ecc71',
  warning:  '#f39c12',
  danger:   '#e74c3c',
  info:     '#45B7D1',
  text:     '#FFFFFF',
  textMuted:'rgba(255,255,255,0.6)',
  textDim:  'rgba(255,255,255,0.4)',
  border:   'rgba(255,255,255,0.08)',
  borderBrand: 'rgba(201,168,76,0.3)',
};

export const radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const typography = {
  display:    { fontSize: 36, fontWeight: '900' },
  heading:    { fontSize: 22, fontWeight: '800' },
  subheading: { fontSize: 16, fontWeight: '700' },
  body:       { fontSize: 14, fontWeight: '400' },
  bodyBold:   { fontSize: 14, fontWeight: '700' },
  caption:    { fontSize: 11, fontWeight: '600' },
  micro:      { fontSize: 10, fontWeight: '600' },
};
