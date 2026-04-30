// ─── use-camera-filter-marks ─────────────────────────────────────────────────
// JS-thread mark sinks for the camera filter worklet (see use-camera-filter.ts).
// Extracted so the main hook stays under the project-wide 200-line rule.
//
// These helpers are called via `runOnJS(...)` from the frame processor on
// sampled frames (1-in-N) plus once after every preset swap. They mutate the
// global `perf-marks` store; consumer reads via `summary()` for L1/L2/L6.

import { mark, MARKS } from '../services/perf-marks';

/**
 * Bridge sampled per-frame timings (worklet `performance.now()` delta) into
 * the JS-side mark store. Fires only 1-in-N frames so runOnJS overhead is
 * negligible. `deltaMs` is informational; the mark pair is the canonical
 * measurement consumed by `perf-marks.summary().frameMs`.
 */
export function recordFrameSampleJS(_deltaMs: number): void {
  mark(MARKS.FRAME_PROC_START);
  mark(MARKS.FRAME_PROC_END);
}

/**
 * Mark the moment the worklet first observed a preset swap, completing the
 * L6 (preset-switch end-to-end) measurement. PRESET_MUTATE_START was set on
 * the JS thread inside `setSelectedPreset`; this stamps the END side here.
 *
 * `frameMsAtObserve` is the worklet-side `performance.now()` reading at the
 * frame the swap was detected — informational, not used by `summary()` since
 * the JS-side mark uses its own clock. Consumers should rely on the mark
 * pair, not the param.
 */
export function markPresetAppliedJS(
  _presetId: string,
  _frameMsAtObserve: number,
): void {
  mark(MARKS.PRESET_MUTATE_APPLIED);
}
