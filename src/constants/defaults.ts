import { ImageAdjustments } from '../types';

// ─── Identity / default values ─────────────────────────────────────────────
// v1.3: optional Split Toning, HSL, Tone Curve fields default to identity.
// Builtin presets that don't set them inherit identity → no visual regression.

export const IDENTITY_HSL: number[] = [0, 0, 0, 0, 0, 0, 0, 0];

export const IDENTITY_TONE_CURVE: Array<{ input: number; output: number }> = [
  { input: 0,    output: 0 },
  { input: 0.33, output: 0.33 },
  { input: 0.66, output: 0.66 },
  { input: 1,    output: 1 },
];

// Default (neutral) adjustments — no effect applied
export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brightness:  0,
  contrast:    1,
  saturation:  1,
  temperature: 0,
  tint:        0,
  highlights:  0,
  shadows:     0,
  fade:        0,
  grain:       0,
  vignette:    0,

  // v1.3 identity — no toning / hsl / curve
  splitToneShadowHue:      0,
  splitToneShadowSat:      0,
  splitToneHighlightHue:   0,
  splitToneHighlightSat:   0,

  hslHueShifts:   [...IDENTITY_HSL],
  hslSaturations: [...IDENTITY_HSL],
  hslLuminances:  [...IDENTITY_HSL],

  toneCurve: IDENTITY_TONE_CURVE.map((p) => ({ ...p })),
};

// Slider ranges for each adjustment (legacy 10 knobs only — new v1.3 panels
// own their own ranges in their respective panel components).
export const ADJUSTMENT_RANGES: Record<
  | 'brightness' | 'contrast' | 'saturation' | 'temperature' | 'tint'
  | 'highlights' | 'shadows' | 'fade' | 'grain' | 'vignette',
  { min: number; max: number; step: number }
> = {
  brightness:  { min: -1,   max: 1,   step: 0.01 },
  contrast:    { min: 0,    max: 2,   step: 0.01 },
  saturation:  { min: 0,    max: 2,   step: 0.01 },
  temperature: { min: -1,   max: 1,   step: 0.01 },
  tint:        { min: -1,   max: 1,   step: 0.01 },
  highlights:  { min: -1,   max: 1,   step: 0.01 },
  shadows:     { min: -1,   max: 1,   step: 0.01 },
  fade:        { min: 0,    max: 1,   step: 0.01 },
  grain:       { min: 0,    max: 1,   step: 0.01 },
  vignette:    { min: 0,    max: 1,   step: 0.01 },
};

// Human-readable labels (legacy 10 knobs)
export const ADJUSTMENT_LABELS: Record<
  | 'brightness' | 'contrast' | 'saturation' | 'temperature' | 'tint'
  | 'highlights' | 'shadows' | 'fade' | 'grain' | 'vignette',
  string
> = {
  brightness:  'Brightness',
  contrast:    'Contrast',
  saturation:  'Saturation',
  temperature: 'Temperature',
  tint:        'Tint',
  highlights:  'Highlights',
  shadows:     'Shadows',
  fade:        'Fade',
  grain:       'Grain',
  vignette:    'Vignette',
};

// ─── HSL Bands ──────────────────────────────────────────────────────────────
// Lightroom convention: red, orange, yellow, green, aqua, blue, purple, magenta.
// Each band's *center hue* in degrees on the 0..360 wheel.
export const HSL_BAND_NAMES = [
  'Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta',
] as const;

export const HSL_BAND_COLORS: readonly string[] = [
  '#E53935', '#FB8C00', '#FDD835', '#43A047',
  '#00BCD4', '#1E88E5', '#8E24AA', '#D81B60',
];

export const HSL_BAND_HUE_DEG: readonly number[] = [
  0, 30, 60, 120, 180, 220, 280, 320,
];
