import { ImageAdjustments } from '../types';

// Default (neutral) adjustments — no effect applied
export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  fade: 0,
  grain: 0,
  vignette: 0,
};

// Slider ranges for each adjustment
export const ADJUSTMENT_RANGES: Record<keyof ImageAdjustments, { min: number; max: number; step: number }> = {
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

// Human-readable labels
export const ADJUSTMENT_LABELS: Record<keyof ImageAdjustments, string> = {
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
