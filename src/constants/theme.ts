// ─── Dark Film-Aesthetic Theme ───────────────────────────────────────────────

export const COLORS = {
  // Backgrounds
  background:      '#0A0A0A',
  surface:         '#141414',
  surfaceElevated: '#1E1E1E',
  border:          '#2A2A2A',

  // Text
  textPrimary:     '#F0EDE8',
  textSecondary:   '#8A8582',
  textMuted:       '#4A4744',

  // Accent — warm analog amber
  accent:          '#C9A96E',
  accentDark:      '#8A7048',

  // Status
  success:         '#6EAF8A',
  error:           '#C96E6E',

  // Overlays
  overlay:         'rgba(0, 0, 0, 0.6)',
  shimmer:         'rgba(201, 169, 110, 0.08)',
} as const;

export const FONTS = {
  regular:   'System',
  mono:      'System',
} as const;

export const SPACING = {
  xs:  4,
  sm:  8,
  md:  16,
  lg:  24,
  xl:  32,
  xxl: 48,
} as const;

export const BORDER_RADIUS = {
  sm:   6,
  md:   12,
  lg:   20,
  full: 999,
} as const;

export const TIMING = {
  fast:   150,
  normal: 250,
  slow:   400,
} as const;
