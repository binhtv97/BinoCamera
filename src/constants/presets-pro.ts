import { FilmPreset } from '../types';

// v1.1 Pro Looks Pack — exploits the full v1.3 engine (split-tone, HSL
// per-band, tone curve). Numerical values below are calibration starting
// points — tweak live on iPhone 16 Pro via the spike harness.
//
// HSL band order: [red, orange, yellow, green, aqua, blue, purple, magenta].
// Tone curve must have exactly 4 anchor points; outputs must be monotonic.
// Split-tone hue is 0–360°, saturation 0–1.

export const PRO_PRESETS: FilmPreset[] = [
  {
    id: 'cyanotype',
    name: 'Cyanotype',
    description: 'Alternative process — monochrome blue, sun-print look',
    thumbnail: '#1B4D7A',
    category: 'pro',
    adjustments: {
      brightness: 0, contrast: 1.1, saturation: 0,
      temperature: 0, tint: 0, highlights: 0, shadows: 0,
      fade: 0.1, grain: 0.12, vignette: 0.2,
      splitToneShadowHue: 220, splitToneShadowSat: 0.85,
      splitToneHighlightHue: 195, splitToneHighlightSat: 0.55,
    },
  },
  {
    id: 'teal_orange',
    name: 'Teal & Orange',
    description: 'Hollywood blockbuster — orange skin, teal shadows',
    thumbnail: '#1F5F6B',
    category: 'pro',
    adjustments: {
      brightness: 0, contrast: 1.15, saturation: 0.95,
      temperature: 0, tint: 0, highlights: 0, shadows: 0,
      fade: 0, grain: 0.1, vignette: 0.18,
      splitToneShadowHue: 200, splitToneShadowSat: 0.6,
      splitToneHighlightHue: 30, splitToneHighlightSat: 0.55,
    },
  },
  {
    id: 'bleach_bypass',
    name: 'Bleach Bypass',
    description: 'War film grit — high contrast, near-monochrome with color leak',
    thumbnail: '#6F6F6F',
    category: 'pro',
    adjustments: {
      brightness: 0, contrast: 1.35, saturation: 0.45,
      temperature: 0, tint: 0, highlights: 0.05, shadows: -0.1,
      fade: 0, grain: 0.22, vignette: 0.28,
      hslSaturations: [-0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5],
      toneCurve: [
        { input: 0,    output: 0 },
        { input: 0.33, output: 0.18 },
        { input: 0.66, output: 0.85 },
        { input: 1,    output: 1 },
      ],
    },
  },
  {
    id: 'cross_process',
    name: 'Cross Process',
    description: 'Wrong-chemistry film — yellow highlights, cyan shadows, punchy S-curve',
    thumbnail: '#B8C04F',
    category: 'pro',
    adjustments: {
      brightness: 0, contrast: 1.2, saturation: 1.1,
      temperature: 0, tint: 0, highlights: 0, shadows: 0,
      fade: 0.06, grain: 0.18, vignette: 0.22,
      splitToneShadowHue: 190, splitToneShadowSat: 0.4,
      splitToneHighlightHue: 50, splitToneHighlightSat: 0.5,
      hslSaturations: [0, 0, 0, -0.4, -0.4, 0, 0, 0],
      toneCurve: [
        { input: 0,    output: 0 },
        { input: 0.33, output: 0.42 },
        { input: 0.66, output: 0.75 },
        { input: 1,    output: 1 },
      ],
    },
  },
  {
    id: 'korean_bright',
    name: 'Korean Bright',
    description: 'Bright airy K-style — lifted shadows, muted skin, soft glow',
    thumbnail: '#F5DCD0',
    category: 'pro',
    adjustments: {
      brightness: 0.06, contrast: 0.95, saturation: 0.9,
      temperature: 0.04, tint: 0, highlights: 0.05, shadows: 0.1,
      fade: 0.18, grain: 0.08, vignette: 0.1,
      hslSaturations: [-0.3, -0.3, 0, 0, 0, 0, 0, 0],
      hslLuminances:  [0.2, 0.2, 0, 0, 0, 0, 0, 0],
      toneCurve: [
        { input: 0,    output: 0 },
        { input: 0.33, output: 0.45 },
        { input: 0.66, output: 0.72 },
        { input: 1,    output: 1 },
      ],
    },
  },
];
