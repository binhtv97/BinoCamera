// ─── perf-marks ──────────────────────────────────────────────────────────────
// Tiny synchronous instrumentation module for the capture pipeline.
// Defined per @PERF report §5.2 (perf-budgets.md). Single integration point
// for all perf telemetry; in __DEV__ logs to Metro console, in release gated
// behind EXPO_PUBLIC_PERF_TELEMETRY=1 (off by default — hobby project).
//
// 12 named marks for the capture pipeline + 4 cold/warm-start app marks.
// One named flow can be in-flight per name; calling mark() twice with the
// same name overwrites the previous timestamp (intentional — restart flow).
//
// USAGE:
//   import { mark, measure, summary, resetMarks } from '../services/perf-marks';
//   mark(MARKS.SHUTTER_TAP);
//   ... await camera.capturePhoto();
//   mark(MARKS.TAKE_PHOTO_END);
//   const dt = measure(MARKS.SHUTTER_TAP, MARKS.TAKE_PHOTO_END);
//   console.log('summary:', summary());

// ─── Mark IDs (string literal union for type safety) ──────────────────────────

export const MARKS = {
  // App lifecycle (cold/warm start; per perf-budgets §5.3)
  APP_JS_START:           'app.js_start',
  APP_FIRST_RENDER:       'app.first_render',
  CAMERA_SESSION_STARTED: 'camera.session_started',
  CAMERA_FIRST_FRAME:     'camera.first_frame',

  // Capture pipeline (12 marks; per perf-budgets §5.2)
  SHUTTER_TAP:        'capture.shutter_tap',
  TAKE_PHOTO_START:   'capture.takePhoto.start',
  TAKE_PHOTO_END:     'capture.takePhoto.end',
  DECODE_START:       'capture.skia.decode.start',
  DECODE_END:         'capture.skia.decode.end',
  DRAW_START:         'capture.skia.draw.start',
  DRAW_END:           'capture.skia.draw.end',
  ENCODE_START:       'capture.encode.start',
  ENCODE_END:         'capture.encode.end',
  FS_WRITE_START:     'capture.fs.write.start',
  FS_WRITE_END:       'capture.fs.write.end',
  MEDIALIB_SAVE_START: 'capture.medialib.save.start',
  MEDIALIB_SAVE_END:   'capture.medialib.save.end',
  REVIEW_MOUNTED:     'capture.review_mounted',

  // P3 high-level capture pipeline (per dispatch — coarser checkpoints than
  // the §5.2 fine-grained marks above; both run concurrently so we can read
  // either the breakdown OR the headline L3 number).
  CAPTURE_START:        'p3.capture.start',
  CAPTURE_TAKEN:        'p3.capture.taken',
  CAPTURE_DECODED:      'p3.capture.decoded',
  CAPTURE_GRADED:       'p3.capture.graded',
  CAPTURE_EXIF_COPIED:  'p3.capture.exif_copied',
  CAPTURE_SAVED:        'p3.capture.saved',

  // P2 live-filter pipeline (per perf-budgets §1 L1/L2/L6 + §5.1)
  // FRAME_PROC_START/END: sampled per-frame worklet timing. Sampling rate
  // controlled at the call site to avoid corrupting the measurement (1-in-N).
  // PRESET_MUTATE_START: JS-thread timestamp at the moment a new ColorMatrix
  // is written into the SharedValue.
  // PRESET_MUTATE_APPLIED: written by the next frame's worklet (via runOnJS)
  // once the new matrix has been observed; gives end-to-end L6 latency
  // (target <=33ms, hard fail >100ms per perf-budgets L6).
  FRAME_PROC_START:        'preview.frame.start',
  FRAME_PROC_END:          'preview.frame.end',
  PRESET_MUTATE_START:     'preview.preset.mutate.start',
  PRESET_MUTATE_APPLIED:   'preview.preset.mutate.applied',

  // v2.1 video recording marks. RECORDING_START at user tap (recorder
  // creation + startRecording call). RECORDING_STOP when stopRecording
  // resolves (file finalization in flight). VIDEO_SAVED when the file has
  // been written to MediaLibrary.
  RECORDING_START:  'video.recording.start',
  RECORDING_STOP:   'video.recording.stop',
  VIDEO_SAVED:      'video.saved',

  // v2.4 native-grading marks. VIDEO_PROCESS_START fires when the native
  // AVFoundation pipeline begins; VIDEO_PROCESS_END when the graded MP4 has
  // been written. Difference = wall-clock time the user waits in 'processing'.
  VIDEO_PROCESS_START: 'video.process.start',
  VIDEO_PROCESS_END:   'video.process.end',
} as const;

export type MarkName = (typeof MARKS)[keyof typeof MARKS];

// ─── Internal state ──────────────────────────────────────────────────────────

const timestamps: Map<string, number> = new Map();
const PERF_TELEMETRY_ON =
  // eslint-disable-next-line no-undef
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  process.env.EXPO_PUBLIC_PERF_TELEMETRY === '1';

function now(): number {
  // performance.now() is available on RN's Hermes >=0.71; fallback to Date.now()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g: any = globalThis;
  if (g.performance && typeof g.performance.now === 'function') {
    return g.performance.now();
  }
  return Date.now();
}

// ─── Public API ───────────────────────────────────────────────────────────────

/** Record a timestamp under the given mark name. Idempotent overwrite. */
export function mark(name: MarkName): number {
  const t = now();
  if (PERF_TELEMETRY_ON) {
    timestamps.set(name, t);
  }
  return t;
}

/** Get the recorded timestamp for a mark, or undefined. */
export function getMark(name: MarkName): number | undefined {
  return timestamps.get(name);
}

/** Compute elapsed ms between two marks (b - a). Returns NaN if either missing. */
export function measure(start: MarkName, end: MarkName): number {
  const a = timestamps.get(start);
  const b = timestamps.get(end);
  if (a === undefined || b === undefined) return NaN;
  return b - a;
}

/**
 * Build a structured summary of the capture pipeline (per @PERF L3 reporting).
 * Only valid after a full capture flow has been instrumented.
 */
export function summary(): Record<string, number> {
  return {
    takePhotoMs:    measure(MARKS.TAKE_PHOTO_START,   MARKS.TAKE_PHOTO_END),
    decodeMs:       measure(MARKS.DECODE_START,       MARKS.DECODE_END),
    drawMs:         measure(MARKS.DRAW_START,         MARKS.DRAW_END),
    encodeMs:       measure(MARKS.ENCODE_START,       MARKS.ENCODE_END),
    fsWriteMs:      measure(MARKS.FS_WRITE_START,     MARKS.FS_WRITE_END),
    saveLibMs:      measure(MARKS.MEDIALIB_SAVE_START, MARKS.MEDIALIB_SAVE_END),
    totalShutterToSavedMs: measure(MARKS.SHUTTER_TAP, MARKS.MEDIALIB_SAVE_END),
    coldStartMs:    measure(MARKS.APP_JS_START,       MARKS.CAMERA_FIRST_FRAME),
    // P3 — L3 capture latency (CAPTURE_START → CAPTURE_SAVED). Headline
    // number for the L3 budget (target <=2.0s, ceiling 2.5s, fail >3.5s
    // per perf-budgets §1).
    captureMs:      measure(MARKS.CAPTURE_START,      MARKS.CAPTURE_SAVED),
    // L6 — preset-switch end-to-end latency (JS write -> worklet observed).
    presetSwitchMs: measure(MARKS.PRESET_MUTATE_START, MARKS.PRESET_MUTATE_APPLIED),
    // L1/L2 — last sampled frame time (single sample, not p95).
    frameMs:        measure(MARKS.FRAME_PROC_START,    MARKS.FRAME_PROC_END),
  };
}

/** Dump the summary to console in __DEV__. No-op in release w/o telemetry env. */
export function logSummary(label: string = 'capture'): void {
  if (!PERF_TELEMETRY_ON) return;
  const s = summary();
  // eslint-disable-next-line no-console
  console.log(`[perf-marks] ${label}`, s);
}

/** Clear all recorded marks. Call between captures so each flow is isolated. */
export function resetMarks(): void {
  timestamps.clear();
}

/** Read all current marks as plain object (for QA JSON dumps per perf-budgets §5.4). */
export function snapshot(): Record<string, number> {
  return Object.fromEntries(timestamps);
}
