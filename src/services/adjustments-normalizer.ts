// ─── adjustments-normalizer ─────────────────────────────────────────────────
// Single source of truth for the `ImageAdjustments` shape invariant.
//
// Why this exists: prior to this module the contract "an ImageAdjustments
// object has 10 scalar fields in range + a 4-anchor tone curve + three
// 8-band HSL arrays + 4 split-tone numbers" was enforced by inline checks
// scattered across 5+ files (preset-storage `isValidAdjustments` covered
// ONLY the 10 legacy fields, `pad8` truncated HSL silently, `vec4Curve`
// silently fell back to identity for length≠4, etc.). Bug surface:
//   • A storage write of `toneCurve: "junk"` would pass validation and only
//     get silently swallowed by `vec4Curve` downstream — no warn anywhere.
//   • The native video pipeline (`use-camera-recorder` → `gradeVideo`)
//     received whatever shape happened to pass through, with no length gate.
//   • Adding a v1.4 field would require touching every check site.
//
// Contract this module guarantees on its output:
//   • All 10 legacy scalars present, finite, clamped to ADJUSTMENT_RANGES.
//   • `splitToneShadowHue` / `splitToneHighlightHue` in [0, 360).
//   • `splitToneShadowSat` / `splitToneHighlightSat` in [0, 1].
//   • `hslHueShifts`, `hslSaturations`, `hslLuminances`: length exactly 8,
//     each value finite + in [-1, 1].
//   • `toneCurve`: exactly 4 anchors, sorted ascending by `input`,
//     each `input`/`output` finite + in [0, 1].
//
// Repair semantics: never throws. Anything that fails to coerce becomes its
// identity value, and the failure is reported in `repaired[]` for __DEV__
// observability. Production builds never log; the repair list is a thin
// observability channel, not control flow.

import type { ImageAdjustments } from '../types';
import {
  ADJUSTMENT_RANGES,
  DEFAULT_ADJUSTMENTS,
  IDENTITY_HSL,
  IDENTITY_TONE_CURVE,
} from '../constants/defaults';

export interface NormalizeResult {
  /** A guaranteed-valid ImageAdjustments. Safe to pass downstream. */
  adjustments: ImageAdjustments;
  /**
   * Field-keyed repair tags emitted whenever the normalizer had to fix
   * something. Example tags: 'brightness.type', 'toneCurve.length',
   * 'hslHueShifts.order'. Empty when input was already valid.
   */
  repaired: string[];
}

// ─── Internal helpers ──────────────────────────────────────────────────────

function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function clampInclusive(v: number, lo: number, hi: number): number {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

/** Wrap a hue value into [0, 360). Handles negative + arbitrarily-large input. */
function wrapHue(v: number): number {
  const w = ((v % 360) + 360) % 360;
  return w;
}

/**
 * Coerce + clamp one of the legacy 10 scalar fields. Records the failure
 * mode (`.type` for non-numeric, `.range` for out-of-range) into `repaired`.
 */
function normalizeScalar(
  key: keyof typeof ADJUSTMENT_RANGES,
  raw: unknown,
  repaired: string[],
): number {
  const range = ADJUSTMENT_RANGES[key];
  if (!isFiniteNumber(raw)) {
    repaired.push(`${key}.type`);
    return DEFAULT_ADJUSTMENTS[key] as number;
  }
  if (raw < range.min || raw > range.max) {
    repaired.push(`${key}.range`);
    return clampInclusive(raw, range.min, range.max);
  }
  return raw;
}

/**
 * Hue scalar coercion → [0, 360). Out-of-range gets wrapped (NOT clamped) —
 * hues are circular, 370° should become 10° not 360°.
 */
function normalizeHue(
  key: string,
  raw: unknown,
  repaired: string[],
): number {
  if (raw === undefined) return 0;
  if (!isFiniteNumber(raw)) {
    repaired.push(`${key}.type`);
    return 0;
  }
  if (raw < 0 || raw >= 360) {
    repaired.push(`${key}.range`);
    return wrapHue(raw);
  }
  return raw;
}

/** Saturation scalar for split toning → [0, 1]. Undefined → 0 (identity). */
function normalizeSplitSat(
  key: string,
  raw: unknown,
  repaired: string[],
): number {
  if (raw === undefined) return 0;
  if (!isFiniteNumber(raw)) {
    repaired.push(`${key}.type`);
    return 0;
  }
  if (raw < 0 || raw > 1) {
    repaired.push(`${key}.range`);
    return clampInclusive(raw, 0, 1);
  }
  return raw;
}

/**
 * 8-element HSL array (`hslHueShifts` / `hslSaturations` / `hslLuminances`).
 * Length is fixed at 8 (one entry per Lightroom HSL band). Each value lives
 * in [-1, 1].
 */
function normalizeHslArray(
  key: string,
  raw: unknown,
  repaired: string[],
): number[] {
  if (raw === undefined) return [...IDENTITY_HSL];
  if (!Array.isArray(raw)) {
    repaired.push(`${key}.type`);
    return [...IDENTITY_HSL];
  }
  if (raw.length !== 8) {
    repaired.push(`${key}.length`);
  }
  const out = new Array<number>(8);
  for (let i = 0; i < 8; i++) {
    const v = raw[i];
    if (!isFiniteNumber(v)) {
      if (v !== undefined) repaired.push(`${key}[${i}].type`);
      out[i] = 0;
      continue;
    }
    if (v < -1 || v > 1) {
      repaired.push(`${key}[${i}].range`);
      out[i] = clampInclusive(v, -1, 1);
    } else {
      out[i] = v;
    }
  }
  return out;
}

/**
 * 4-anchor tone curve. Each anchor is `{ input, output }` in [0, 1]. The
 * downstream Skia path code + native video grade both assume EXACTLY 4
 * anchors sorted ascending by input — enforce both here.
 */
function normalizeToneCurve(
  raw: unknown,
  repaired: string[],
): Array<{ input: number; output: number }> {
  if (raw === undefined) {
    return IDENTITY_TONE_CURVE.map((p) => ({ ...p }));
  }
  if (!Array.isArray(raw)) {
    repaired.push('toneCurve.type');
    return IDENTITY_TONE_CURVE.map((p) => ({ ...p }));
  }
  if (raw.length !== 4) {
    repaired.push('toneCurve.length');
    return IDENTITY_TONE_CURVE.map((p) => ({ ...p }));
  }

  const anchors: Array<{ input: number; output: number }> = [];
  let anyBadAnchor = false;
  for (let i = 0; i < 4; i++) {
    const a = raw[i];
    if (a == null || typeof a !== 'object') {
      repaired.push(`toneCurve[${i}].type`);
      anyBadAnchor = true;
      anchors.push({ ...IDENTITY_TONE_CURVE[i] });
      continue;
    }
    const ao = a as Record<string, unknown>;
    if (!isFiniteNumber(ao.input) || !isFiniteNumber(ao.output)) {
      repaired.push(`toneCurve[${i}].type`);
      anyBadAnchor = true;
      anchors.push({ ...IDENTITY_TONE_CURVE[i] });
      continue;
    }
    let { input, output } = ao as { input: number; output: number };
    if (input < 0 || input > 1) {
      repaired.push(`toneCurve[${i}].input.range`);
      input = clampInclusive(input, 0, 1);
    }
    if (output < 0 || output > 1) {
      repaired.push(`toneCurve[${i}].output.range`);
      output = clampInclusive(output, 0, 1);
    }
    anchors.push({ input, output });
  }

  // If any anchor was replaced with identity, skip the sort step — it would
  // hide the corruption signal. The replaced identity values are already
  // monotonically sorted by construction.
  if (!anyBadAnchor) {
    let needsSort = false;
    for (let i = 1; i < 4; i++) {
      if (anchors[i].input < anchors[i - 1].input) {
        needsSort = true;
        break;
      }
    }
    if (needsSort) {
      repaired.push('toneCurve.order');
      anchors.sort((p, q) => p.input - q.input);
    }
  }

  return anchors;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Normalize an arbitrary value into a guaranteed-valid ImageAdjustments.
 * Returns both the value and a list of repair tags so __DEV__ callers can
 * surface what was fixed.
 *
 * Never throws. Use this at every ingress (storage load, preset apply,
 * pre-native-call) to make every downstream consumer's invariant trivially
 * provable.
 */
export function normalizeAdjustments(raw: unknown): NormalizeResult {
  const repaired: string[] = [];

  // Accept anything — coerce to record-ish view for typed access.
  const o: Record<string, unknown> =
    raw != null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  if (raw == null || typeof raw !== 'object') {
    repaired.push('root.type');
  }

  const adjustments: ImageAdjustments = {
    brightness:  normalizeScalar('brightness',  o.brightness,  repaired),
    contrast:    normalizeScalar('contrast',    o.contrast,    repaired),
    saturation:  normalizeScalar('saturation',  o.saturation,  repaired),
    temperature: normalizeScalar('temperature', o.temperature, repaired),
    tint:        normalizeScalar('tint',        o.tint,        repaired),
    highlights:  normalizeScalar('highlights',  o.highlights,  repaired),
    shadows:     normalizeScalar('shadows',     o.shadows,     repaired),
    fade:        normalizeScalar('fade',        o.fade,        repaired),
    grain:       normalizeScalar('grain',       o.grain,       repaired),
    vignette:    normalizeScalar('vignette',    o.vignette,    repaired),

    splitToneShadowHue:    normalizeHue('splitToneShadowHue',    o.splitToneShadowHue,    repaired),
    splitToneShadowSat:    normalizeSplitSat('splitToneShadowSat', o.splitToneShadowSat,  repaired),
    splitToneHighlightHue: normalizeHue('splitToneHighlightHue', o.splitToneHighlightHue, repaired),
    splitToneHighlightSat: normalizeSplitSat('splitToneHighlightSat', o.splitToneHighlightSat, repaired),

    hslHueShifts:   normalizeHslArray('hslHueShifts',   o.hslHueShifts,   repaired),
    hslSaturations: normalizeHslArray('hslSaturations', o.hslSaturations, repaired),
    hslLuminances:  normalizeHslArray('hslLuminances',  o.hslLuminances,  repaired),

    toneCurve: normalizeToneCurve(o.toneCurve, repaired),
  };

  return { adjustments, repaired };
}

/**
 * Convenience wrapper for the common "I don't care about repair tags, give
 * me a clean value" path. Still emits a __DEV__ warn when something was
 * fixed so silent data corruption never goes unnoticed in the dev console.
 */
export function ensureAdjustments(
  raw: unknown,
  source: string = 'unknown',
): ImageAdjustments {
  const result = normalizeAdjustments(raw);
  if (__DEV__ && result.repaired.length > 0) {
    // eslint-disable-next-line no-console
    console.warn(
      `[adjustments-normalizer] repaired ${result.repaired.length} field(s)` +
        ` from "${source}":`,
      result.repaired,
    );
  }
  return result.adjustments;
}
