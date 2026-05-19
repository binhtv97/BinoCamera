// ─── color-shader-uniforms ─────────────────────────────────────────────────
// Pure-data builders for the v1.3 color SkSL uniform set. Split out of
// `color-shader.ts` to keep that module under the 200-line cap.
//
// Public API:
//   • ColorShaderUniforms — strict named-tuple shape (matches SkSL slots)
//   • buildColorUniforms(adjustments) — full editor path
//   • uniformsFromGrade(adjustments | flat-matrix) — capture path (legacy
//     callers passing a 20-element ColorMatrix get identity for v1.3 stages)
//   • flattenUniforms(uniforms) — flat number[] in declaration order
//
// Identity rule: every adjustment field has an identity value such that
// undefined inputs produce zero visual change.

import type { ImageAdjustments } from '../types';
import { buildColorMatrix } from './colorMatrix';
import {
  DEFAULT_ADJUSTMENTS,
  IDENTITY_HSL,
  IDENTITY_TONE_CURVE,
} from '../constants/defaults';

/**
 * Strict shape consumed by the SkSL — mirrors uniforms in color-shader-source.ts.
 * The index signature is required by Skia's `<RuntimeShader uniforms>` prop
 * type (`Uniforms = Record<string, ...>`); without it TypeScript rejects our
 * named tuple as an incompatible record.
 */
export interface ColorShaderUniforms {
  [key: string]: readonly number[] | number[];
  cmRow0: [number, number, number, number];
  cmRow1: [number, number, number, number];
  cmRow2: [number, number, number, number];
  cmBias: [number, number, number, number];
  toneCurveX: [number, number, number, number];
  toneCurveY: [number, number, number, number];
  hslHueRGYG: [number, number, number, number];
  hslHueABPM: [number, number, number, number];
  hslSatRGYG: [number, number, number, number];
  hslSatABPM: [number, number, number, number];
  hslLumRGYG: [number, number, number, number];
  hslLumABPM: [number, number, number, number];
  splitShadowTint: [number, number, number, number];
  splitHighlightTint: [number, number, number, number];
}

const DEG_TO_RAD = Math.PI / 180;

// HSL value mappings — keep in lockstep with the SkSL math contract.
//   hueShift  -1..1  →  -60°..+60°  (in radians for the shader)
//   sat       -1..1  →   0..2 multiplier
//   lum       -1..1  →  -0.3..+0.3 additive offset
const HSL_HUE_RANGE_DEG = 60;
const HSL_LUM_RANGE = 0.3;

function hslHueRad(v: number): number {
  return v * HSL_HUE_RANGE_DEG * DEG_TO_RAD;
}
function hslSatMul(v: number): number {
  return 1 + v;
}
function hslLumOff(v: number): number {
  return v * HSL_LUM_RANGE;
}

// Input invariant: `arr` is exactly 8 numbers (guaranteed by
// `adjustments-normalizer.ts`). The legacy lenient version pad/truncated
// silently which hid corrupted shapes from upstream — now we assert in dev
// so regressions are loud, and fall back defensively in release.
function take8(arr: number[] | undefined): number[] {
  if (arr != null && arr.length === 8) return arr;
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.warn(
      '[color-shader-uniforms] HSL array shape violation — expected length 8, got',
      arr == null ? 'undefined' : arr.length,
    );
  }
  if (arr == null) return [...IDENTITY_HSL];
  if (arr.length >= 8) return arr.slice(0, 8);
  return [...arr, ...IDENTITY_HSL.slice(arr.length)];
}

/** Convert a hue in degrees + saturation to a `(r,g,b,amount)` tint vec4. */
function hueSatToTint(
  hueDeg: number | undefined,
  sat: number | undefined,
): [number, number, number, number] {
  const amount = Math.max(0, Math.min(1, sat ?? 0));
  if (amount <= 0) return [0, 0, 0, 0];
  // Full-saturation full-lightness HSL→RGB at the requested hue.
  const h = (((hueDeg ?? 0) % 360) + 360) % 360;
  const c = 1; // chroma at S=1, L=0.5
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1)      { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else             { r = c; b = x; }
  // Lightness 0.5 — m offset zero (matches HSL math at L=0.5,S=1).
  return [r, g, b, amount];
}

// Input invariant: `curve` is exactly 4 anchors (guaranteed by
// `adjustments-normalizer.ts`). Dev-time warn on shape violation; release
// builds fall back to identity defensively.
function vec4Curve(
  curve: ImageAdjustments['toneCurve'],
  axis: 'input' | 'output',
): [number, number, number, number] {
  if (curve == null || curve.length !== 4) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn(
        '[color-shader-uniforms] toneCurve shape violation — expected length 4, got',
        curve == null ? 'undefined' : curve.length,
      );
    }
    const c = IDENTITY_TONE_CURVE;
    return [c[0][axis], c[1][axis], c[2][axis], c[3][axis]];
  }
  return [curve[0][axis], curve[1][axis], curve[2][axis], curve[3][axis]];
}

/**
 * Build uniforms object for the v1.3 color shader from a full ImageAdjustments
 * object. Undefined optional fields produce identity values.
 */
export function buildColorUniforms(adj: ImageAdjustments): ColorShaderUniforms {
  // 1. ColorMatrix from existing builder (20 floats, row-major 4x5).
  const m = buildColorMatrix(adj);

  const hue = take8(adj.hslHueShifts);
  const sat = take8(adj.hslSaturations);
  const lum = take8(adj.hslLuminances);

  const shadowTint = hueSatToTint(adj.splitToneShadowHue, adj.splitToneShadowSat);
  const highlightTint = hueSatToTint(
    adj.splitToneHighlightHue,
    adj.splitToneHighlightSat,
  );

  return {
    // Row r: (r0, r1, r2, r3) — RGB-to-R weights, alpha-to-R weight (unused but present)
    cmRow0: [m[0],  m[1],  m[2],  m[3] ],
    cmRow1: [m[5],  m[6],  m[7],  m[8] ],
    cmRow2: [m[10], m[11], m[12], m[13]],
    cmBias: [m[4],  m[9],  m[14], m[19]],

    toneCurveX: vec4Curve(adj.toneCurve, 'input'),
    toneCurveY: vec4Curve(adj.toneCurve, 'output'),

    hslHueRGYG: [hslHueRad(hue[0]), hslHueRad(hue[1]), hslHueRad(hue[2]), hslHueRad(hue[3])],
    hslHueABPM: [hslHueRad(hue[4]), hslHueRad(hue[5]), hslHueRad(hue[6]), hslHueRad(hue[7])],
    hslSatRGYG: [hslSatMul(sat[0]), hslSatMul(sat[1]), hslSatMul(sat[2]), hslSatMul(sat[3])],
    hslSatABPM: [hslSatMul(sat[4]), hslSatMul(sat[5]), hslSatMul(sat[6]), hslSatMul(sat[7])],
    hslLumRGYG: [hslLumOff(lum[0]), hslLumOff(lum[1]), hslLumOff(lum[2]), hslLumOff(lum[3])],
    hslLumABPM: [hslLumOff(lum[4]), hslLumOff(lum[5]), hslLumOff(lum[6]), hslLumOff(lum[7])],

    splitShadowTint: shadowTint,
    splitHighlightTint: highlightTint,
  };
}

/**
 * Build uniforms from either a full ImageAdjustments (editor path) or a flat
 * 20-element ColorMatrix (legacy capture path with no v1.3 fields). Used by
 * `gradeAndEncodeJpeg` to support both call sites without breaking the camera.
 */
export function uniformsFromGrade(
  grade: ImageAdjustments | readonly number[],
): ColorShaderUniforms {
  if (Array.isArray(grade)) {
    const m = grade as readonly number[];
    // Identity for every non-matrix stage; only the ColorMatrix rows are real.
    const u = buildColorUniforms(DEFAULT_ADJUSTMENTS);
    u.cmRow0 = [m[0],  m[1],  m[2],  m[3] ];
    u.cmRow1 = [m[5],  m[6],  m[7],  m[8] ];
    u.cmRow2 = [m[10], m[11], m[12], m[13]];
    u.cmBias = [m[4],  m[9],  m[14], m[19]];
    return u;
  }
  return buildColorUniforms(grade as ImageAdjustments);
}

/**
 * Convenience helper for the legacy imperative capture pipeline. Returns a
 * flat float array in declaration order (matches SkSL uniform slot order).
 * Kept for back-compat — the new ImageFilter path uses
 * `RuntimeShaderBuilder.setUniform(name, value)` directly via named keys.
 */
export function flattenUniforms(u: ColorShaderUniforms): number[] {
  return [
    ...u.cmRow0, ...u.cmRow1, ...u.cmRow2, ...u.cmBias,
    ...u.toneCurveX, ...u.toneCurveY,
    ...u.hslHueRGYG, ...u.hslHueABPM,
    ...u.hslSatRGYG, ...u.hslSatABPM,
    ...u.hslLumRGYG, ...u.hslLumABPM,
    ...u.splitShadowTint, ...u.splitHighlightTint,
  ];
}
