import { ImageAdjustments } from '../types';

// ─── filterService ───────────────────────────────────────────────────────────
// Maps ImageAdjustments → React Native 0.81 native filter array.
// Filter is applied on a wrapping <View>, not directly on <Image>.
//
// Correct RN filter function names:
//   brightness(number)  — 1 = normal, 0.5 = darker, 2 = brighter
//   contrast(number)    — 1 = normal
//   saturate(number)    — 1 = normal, 0 = grayscale    ← NOT "saturation"
//   sepia(number)       — 0 = none, 1 = full sepia
//   hueRotate(number)   — degrees as number (e.g. 30)
//   blur(number)        — pixels as number (e.g. 2)
//   grayscale(number)   — 0 = color, 1 = grayscale

export type RNFilter =
  | { brightness: number }
  | { contrast: number }
  | { saturate: number }
  | { sepia: number }
  | { hueRotate: number }
  | { blur: number }
  | { grayscale: number };

/**
 * Converts our adjustment model into a RN 0.81 filter array.
 * Apply this as `style={{ filter: buildFilterStyle(adj) }}` on a <View>
 * that wraps the <Image>.
 */
export function buildFilterStyle(adj: ImageAdjustments): RNFilter[] {
  const filters: RNFilter[] = [];

  // brightness: our -1..1 → RN 0..2 (1 = neutral)
  filters.push({ brightness: 1 + adj.brightness });

  // contrast: our 0..2, 1 = neutral
  filters.push({ contrast: adj.contrast });

  // saturate: our 0..2, 1 = neutral  ← must be "saturate" not "saturation"
  if (adj.saturation === 0) {
    filters.push({ grayscale: 1 });
  } else {
    filters.push({ saturate: adj.saturation });
  }

  // temperature warm → sepia tint, cool → hue rotate toward blue
  if (adj.temperature > 0) {
    filters.push({ sepia: adj.temperature * 0.45 });
  } else if (adj.temperature < 0) {
    filters.push({ hueRotate: adj.temperature * -20 });
  }

  // tint: green/magenta → hue shift
  if (adj.tint !== 0) {
    filters.push({ hueRotate: adj.tint * 15 });
  }

  // fade/matte: lower contrast + slight brighten
  if (adj.fade > 0) {
    filters.push({ brightness: 1 + adj.fade * 0.15 });
    filters.push({ contrast: 1 - adj.fade * 0.3 });
  }

  return filters;
}

export function getGrainOpacity(adj: ImageAdjustments): number {
  return adj.grain;
}

export function getVignetteOpacity(adj: ImageAdjustments): number {
  return adj.vignette * 0.85;
}
