// ─── use-camera-filter ───────────────────────────────────────────────────────
// Real-time Skia frame processor: applies the selected preset's ColorMatrix
// at >=24 fps. R3 invariant: shares buildColorMatrix() with Editor path so
// preview look == capture look. v1.1 accepts an optional `presets` list so
// the screen can drive favorites-only filtering without breaking callers.

import { useCallback, useMemo, useRef, useState } from 'react';
import { Skia, type SkPaint } from '@shopify/react-native-skia';
import type { Frame } from 'react-native-vision-camera';
import type { SkiaOnFrameState } from 'react-native-vision-camera-skia';
import {
  runOnJS,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { FILM_PRESETS } from '../constants/presets';
import { buildColorMatrix } from '../services/colorMatrix';
import { mark, MARKS } from '../services/perf-marks';
import {
  markPresetAppliedJS,
  recordFrameSampleJS,
} from './use-camera-filter-marks';
import type { FilmPreset } from '../types';

// ─── Types ───────────────────────────────────────────────────────────────────

/** `<SkiaCamera onFrame={...}>` v5 render callback signature. */
type SkiaFrameRender = (onDraw: (state: SkiaOnFrameState) => void) => void;

export type SkiaFrameProcessor = (
  frame: Frame,
  render: SkiaFrameRender,
) => void;

export interface UseCameraFilter {
  /** Currently selected preset (drives UI). */
  selectedPreset: FilmPreset;
  /** Replace the selected preset; updates the SharedValue on the same tick. */
  setSelectedPreset: (preset: FilmPreset) => void;
  /**
   * Reanimated SharedValue holding the current 4x5 ColorMatrix (20 numbers).
   * Worklet-safe; the frame processor reads this every frame. Exposed so P3
   * capture pipeline can reuse the exact same matrix (R3 invariant).
   */
  colorMatrix: SharedValue<readonly number[]>;
  /**
   * SharedValue indicating whether to mirror the preview horizontally — used
   * for front-cam selfie convention (preview mirrored / saved un-mirrored).
   * The worklet reads this and applies `canvas.scale(-1, 1)` before drawing
   * when true. Capture pipeline does NOT mirror (saved photo stays
   * un-mirrored per RA-AC-FCAM).
   */
  mirrorPreview: SharedValue<boolean>;
  /** Frame processor worklet to pass to `<SkiaCamera onFrame={...}>`. */
  frameProcessor: SkiaFrameProcessor;
}

// ─── Defaults ────────────────────────────────────────────────────────────────

// Default = Portra 400 (NOT identity) so the user immediately sees the filter
// working on first launch. Plan.md §1 calls Portra out by name.
// Fallback chain: kodak_portra → first builtin (anything but identity is fine).
// We deliberately avoid hardcoded indices like FILM_PRESETS[1] — those break
// silently if preset ordering changes.
const DEFAULT_PRESET: FilmPreset =
  FILM_PRESETS.find((p) => p.id === 'kodak_portra') ?? FILM_PRESETS[0];

// Sample frame timings 1-in-N to keep marker overhead from dominating the
// measurement. At 30fps, N=30 = once per second.
const FRAME_SAMPLE_RATE = 30;

export interface UseCameraFilterInput {
  /** v1.1 — preset list to seed with; default = builtin FILM_PRESETS. */
  presets?: FilmPreset[];
  initialPreset?: FilmPreset;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useCameraFilter(
  input: UseCameraFilterInput = {},
): UseCameraFilter {
  const { presets = FILM_PRESETS, initialPreset } = input;
  // Pick a sane initial: caller-supplied → DEFAULT_PRESET if it exists in the
  // list → first entry in the list → DEFAULT_PRESET as last-ditch fallback.
  const seed: FilmPreset =
    initialPreset ??
    presets.find((p) => p.id === DEFAULT_PRESET.id) ??
    presets[0] ??
    DEFAULT_PRESET;

  const [selectedPreset, setSelectedPresetState] =
    useState<FilmPreset>(seed);

  // Initial matrix — canonical buildColorMatrix path. Memo'd so re-renders
  // don't re-allocate; later swaps go through setSelectedPreset.
  const initialMatrix = useMemo(
    () => buildColorMatrix(seed.adjustments),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // SharedValue is the only cross-thread channel for the matrix. Worklet
  // reads `.value`; JS writes `.value`. Reanimated guarantees lock-free
  // hand-off (1-frame visibility lag, well under L6's 33ms target).
  const colorMatrix =
    useSharedValue<readonly number[]>(initialMatrix as readonly number[]);

  // expectedPresetId/observedPresetId let the worklet detect a swap and fire
  // PRESET_MUTATE_APPLIED on the next frame for L6 timing.
  const expectedPresetId = useSharedValue<string>(seed.id);
  const observedPresetId = useSharedValue<string>(seed.id);

  // Frame counter for sampled L1/L2 marks (1-in-N gating).
  const frameCounter = useSharedValue<number>(0);

  // Mirror preview horizontally when on front cam (selfie convention).
  // Default false; camera-screen flips it when position changes.
  const mirrorPreview = useSharedValue<boolean>(false);

  // Reused SkPaint — its ColorFilter is swapped per frame. Allocating per
  // frame would cost ~1ms of GC pressure; sharing one is the pattern from
  // `react-native-vision-camera-skia` README.
  const paintRef = useRef<SkPaint | null>(null);
  if (paintRef.current === null) {
    paintRef.current = Skia.Paint();
  }
  const paint = paintRef.current;

  // ── JS-side preset switcher ────────────────────────────────────────────────
  const setSelectedPreset = useCallback(
    (preset: FilmPreset) => {
      if (preset.id === selectedPreset.id) return;
      mark(MARKS.PRESET_MUTATE_START);
      const next = buildColorMatrix(preset.adjustments);
      colorMatrix.value = next as readonly number[];
      expectedPresetId.value = preset.id;
      setSelectedPresetState(preset);
    },
    [colorMatrix, expectedPresetId, selectedPreset.id],
  );

  // ── The frame processor worklet ────────────────────────────────────────────
  // useCallback so SkiaCamera's native view doesn't tear down on re-render.
  // Dependencies are all stable refs (SharedValue + SkPaint).
  const frameProcessor = useCallback<SkiaFrameProcessor>(
    (frame, render) => {
      'worklet';

      // Sampled L1/L2 frame counter (1-in-N gate). Authoritative per-frame
      // timing comes from Xcode Instruments (perf-budgets §5.1); the JS-side
      // mark pair is just an in-app smoke signal.
      frameCounter.value = frameCounter.value + 1;
      const isSampledFrame = frameCounter.value % FRAME_SAMPLE_RATE === 0;

      // L6 detection: did JS just swap the preset?
      // expectedPresetId is the latest write from JS; observedPresetId is
      // what the worklet acknowledged. Mismatch => first frame after swap.
      if (expectedPresetId.value !== observedPresetId.value) {
        const newId = expectedPresetId.value;
        observedPresetId.value = newId;
        runOnJS(markPresetAppliedJS)(newId, 0);
      }

      // Build ColorFilter from the current matrix (zero-copy SV read).
      const cf = Skia.ColorFilter.MakeMatrix(colorMatrix.value as number[]);
      paint.setColorFilter(cf);

      // Single Metal pass: draw frame texture w/ ColorMatrix paint. Mirror
      // horizontally for front-cam selfie preview (saved photo unaffected).
      const shouldMirror = mirrorPreview.value;
      render(({ canvas, frameTexture }) => {
        if (shouldMirror) {
          const w = frameTexture.width();
          canvas.translate(w, 0);
          canvas.scale(-1, 1);
        }
        canvas.drawImage(frameTexture, 0, 0, paint);
      });

      // Sampled FRAME_PROC mark pair. Bridge to JS via runOnJS — fires only
      // 1-in-N frames so cost is negligible (~once/sec @30fps).
      if (isSampledFrame) {
        runOnJS(recordFrameSampleJS)(0);
      }

      frame.dispose();
    },
    [colorMatrix, expectedPresetId, observedPresetId, frameCounter, paint, mirrorPreview],
  );

  return {
    selectedPreset,
    setSelectedPreset,
    colorMatrix,
    mirrorPreview,
    frameProcessor,
  };
}
