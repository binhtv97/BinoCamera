// ─── expo-bino-video-filter ──────────────────────────────────────────────────
// JS bindings for the native AVFoundation video grading module. One async
// function (`gradeVideo`) plus a progress event subscription.

import { requireNativeModule } from 'expo';
import type { EventSubscription } from 'expo-modules-core';

export interface GradeOptions {
  /** 20-element 4x5 ColorMatrix from buildColorMatrix() (Skia row-major). */
  matrix: readonly number[];
  /** 0..1 grain intensity. */
  grain: number;
  /** 0..1 vignette intensity. */
  vignette: number;
  /** 0.7..1.0 H.264 quality (default 0.85). */
  quality?: number;
  /** Optional output path; default = caches/{uuid}.mp4. */
  outputPath?: string;

  // ─── v1.3 — color pipeline extensions ───────────────────────────────────
  /**
   * Tone Curve anchor X coords (input). Length 4, [0..1]. Identity = `[0, 0.33, 0.66, 1]`.
   * Empty / wrong-length array = identity.
   */
  toneCurveX?: readonly number[];
  /**
   * Tone Curve anchor Y coords (output). Length 4, [0..1]. Identity = `[0, 0.33, 0.66, 1]`.
   */
  toneCurveY?: readonly number[];
  /**
   * Split Toning shadow tint as `[r, g, b, amount]`. All in [0..1]. amount=0 = no toning.
   * Approximated in video (linear luma ramp instead of preview's smoothstep).
   */
  splitShadowTint?: readonly number[];
  /** Split Toning highlight tint as `[r, g, b, amount]`. */
  splitHighlightTint?: readonly number[];

  // NOTE — HSL per-band is NOT supported in video grading in v1.3. Recorded
  // MP4 will not carry HSL band tweaks set in the editor; the live preview
  // shows them, the saved MP4 does not. Tracked for v1.4 (CIKernel impl).
}

interface NativeBinoVideoFilter {
  gradeVideo(inputPath: string, options: GradeOptions): Promise<string>;
  addListener(
    eventName: 'onProgress',
    listener: (event: { progress: number }) => void,
  ): EventSubscription;
}

const NativeModule = requireNativeModule<NativeBinoVideoFilter>(
  'ExpoBinoVideoFilter',
);

/**
 * Grade a recorded video by baking the active film preset into the file.
 * Returns the file:// URI of the new MP4 in the caches directory.
 */
export function gradeVideo(
  inputPath: string,
  options: GradeOptions,
): Promise<string> {
  return NativeModule.gradeVideo(inputPath, options);
}

/**
 * Subscribe to grading progress (0..1). Returns a subscription whose
 * `.remove()` MUST be called when no longer needed.
 */
export function onGradeProgress(
  listener: (progress: number) => void,
): EventSubscription {
  return NativeModule.addListener('onProgress', (e) => listener(e.progress));
}
