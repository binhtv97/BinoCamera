// ─── use-camera-recorder ─────────────────────────────────────────────────────
// v2.4 — RAW recording → native AVFoundation post-process to bake the active
// preset's adjustments into the final MP4. The user sees the filtered live
// preview while recording, then waits in a 'processing' state while CIFilter
// produces the graded file. Replaces v2.3's FFmpeg path (FFmpeg-kit DOA).
//
// State machine:
//   'idle' | 'recording' | 'stopping' | 'processing' | 'saving'
//   idle      → tap START   → recording
//   recording → tap STOP    → stopping → (onFinished) → processing
//                                       → saving → idle (lastVideoUri = graded)
//   processing fail          → fallback save raw → saving → idle
//
// Snapshot pattern: the `adjustments` prop changes whenever the user picks a
// different preset. We snapshot the value at the moment recording was STARTED
// via a ref so swapping presets between stop and grade invocation cannot
// re-target the grade.
//
// Single-flight via useRef — double-tapping the record button cannot start
// two recordings or stop a non-existent one.

import { useCallback, useEffect, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import {
  CommonResolutions,
  useVideoOutput,
  type CameraVideoOutput,
} from 'react-native-vision-camera';
import type { Recorder } from 'react-native-vision-camera';
import {
  gradeVideo,
  onGradeProgress,
} from '../../modules/expo-bino-video-filter/src';
import { buildColorMatrix } from '../services/colorMatrix';
import { mark, MARKS } from '../services/perf-marks';
import type { ImageAdjustments } from '../types';

export type RecordingState =
  | 'idle'
  | 'recording'
  | 'stopping'
  | 'processing'
  | 'saving';

export interface UseCameraRecorderInput {
  /** Microphone permission grant — drives `enableAudio` flag. Silent if denied. */
  micGranted: boolean;
  /** Active film preset adjustments — baked into the final MP4 by native pipeline. */
  adjustments: ImageAdjustments;
}

export interface UseCameraRecorder {
  videoOutput: CameraVideoOutput;
  recordingState: RecordingState;
  /** Elapsed recording duration in ms. Updated ~20Hz while recording. */
  elapsedMs: number;
  /** Post-process progress in [0,1]. Only meaningful when state==='processing'. */
  processProgress: number;
  lastVideoUri: string | null;
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  clearLastVideo: () => void;
}

// v1.3 — convert hue (deg) + saturation (0..1) to a [r,g,b,amount] tint vector
// for the native module. amount=0 → solid zeros so the native side skips the
// pass entirely. Mirrors `hueSatToTint` in services/color-shader.ts.
function splitToneTint(
  hueDeg: number | undefined,
  sat: number | undefined,
): readonly number[] {
  const amount = Math.max(0, Math.min(1, sat ?? 0));
  if (amount <= 0) return [0, 0, 0, 0];
  const h = (((hueDeg ?? 0) % 360) + 360) % 360;
  const c = 1;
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
  return [r, g, b, amount];
}

async function saveAndCleanup(
  pathToSave: string,
  rawPathToDelete: string | null,
): Promise<void> {
  mark(MARKS.VIDEO_SAVED);
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (!perm.granted) throw new Error('Photo library permission denied.');
  await MediaLibrary.saveToLibraryAsync(pathToSave);
  if (rawPathToDelete != null && rawPathToDelete !== pathToSave) {
    try {
      await FileSystem.deleteAsync(rawPathToDelete, { idempotent: true });
    } catch {
      // Non-fatal — caches will reclaim eventually.
    }
  }
}

export function useCameraRecorder({
  micGranted,
  adjustments,
}: UseCameraRecorderInput): UseCameraRecorder {
  // Output config — FHD 16:9 baseline. fileType 'mov' (iOS default; Android
  // ignores). Bitrate left to system pick (h265 negotiated by codec layer).
  const videoOutput = useVideoOutput({
    targetResolution: CommonResolutions.FHD_16_9,
    enableAudio: micGranted,
    fileType: 'mov',
  });

  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [processProgress, setProcessProgress] = useState<number>(0);
  const [lastVideoUri, setLastVideoUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inFlight = useRef(false);
  const recorderRef = useRef<Recorder | null>(null);
  const startedAt = useRef<number | null>(null);
  const timerHandle = useRef<ReturnType<typeof setInterval> | null>(null);
  const adjustmentsSnapshot = useRef<ImageAdjustments | null>(null);

  const clearTimer = useCallback(() => {
    if (timerHandle.current != null) {
      clearInterval(timerHandle.current);
      timerHandle.current = null;
    }
  }, []);

  const resetIdleState = useCallback(() => {
    recorderRef.current = null;
    startedAt.current = null;
    adjustmentsSnapshot.current = null;
    clearTimer();
    setElapsedMs(0);
    setProcessProgress(0);
    setRecordingState('idle');
  }, [clearTimer]);

  useEffect(() => {
    return () => {
      clearTimer();
      const r = recorderRef.current;
      if (r != null) r.cancelRecording().catch(() => {});
    };
  }, [clearTimer]);

  const handleFinished = useCallback(
    (rawPath: string) => {
      (async () => {
        const adj = adjustmentsSnapshot.current ?? adjustments;
        let savedPath = rawPath;
        try {
          setRecordingState('processing');
          setProcessProgress(0);
          // Subscribe before invoking native — events may fire eagerly.
          const sub = onGradeProgress((p) => setProcessProgress(p));
          let gradedPath: string;
          try {
            mark(MARKS.VIDEO_PROCESS_START);
            const matrix = buildColorMatrix(adj);
            // v1.3 — tone curve + split toning baked into video. HSL bands
            // are skipped natively (no built-in CI filter; deferred to v1.4).
            const tcX = adj.toneCurve?.map((p) => p.input) ?? undefined;
            const tcY = adj.toneCurve?.map((p) => p.output) ?? undefined;
            const shadowTint = splitToneTint(
              adj.splitToneShadowHue,
              adj.splitToneShadowSat,
            );
            const highlightTint = splitToneTint(
              adj.splitToneHighlightHue,
              adj.splitToneHighlightSat,
            );
            gradedPath = await gradeVideo(rawPath, {
              matrix,
              grain: adj.grain,
              vignette: adj.vignette,
              toneCurveX: tcX,
              toneCurveY: tcY,
              splitShadowTint: shadowTint,
              splitHighlightTint: highlightTint,
            });
            mark(MARKS.VIDEO_PROCESS_END);
          } finally {
            sub.remove();
          }
          setRecordingState('saving');
          await saveAndCleanup(gradedPath, rawPath);
          savedPath = gradedPath;
          setLastVideoUri(gradedPath);
        } catch (e) {
          // Grading or save of graded failed — fall back to saving the raw
          // file so the user does not lose footage.
          const msg = e instanceof Error ? e.message : 'Grade failed.';
          // eslint-disable-next-line no-console
          console.warn('[useCameraRecorder] grade error, saving raw:', msg);
          setError(msg);
          try {
            setRecordingState('saving');
            await saveAndCleanup(rawPath, null);
            setLastVideoUri(rawPath);
          } catch (e2) {
            const msg2 = e2 instanceof Error ? e2.message : 'Save failed.';
            // eslint-disable-next-line no-console
            console.warn('[useCameraRecorder] raw save error:', msg2);
            setError(msg2);
          }
        } finally {
          // savedPath used in scope for tracing if needed; avoid lint warn.
          void savedPath;
          resetIdleState();
        }
      })();
    },
    [adjustments, resetIdleState],
  );

  const startRecording = useCallback(async () => {
    if (inFlight.current || recordingState !== 'idle') return;
    inFlight.current = true;
    setError(null);
    setLastVideoUri(null);
    setProcessProgress(0);

    // Snapshot adjustments NOW so a mid-record preset switch can't re-target
    // the grade. Spread to defend against parent mutating the object.
    adjustmentsSnapshot.current = { ...adjustments };

    try {
      mark(MARKS.RECORDING_START);
      const recorder = await videoOutput.createRecorder({});
      recorderRef.current = recorder;

      await recorder.startRecording(handleFinished, (err) => {
        // eslint-disable-next-line no-console
        console.warn('[useCameraRecorder] recording error:', err.message);
        setError(err.message);
        resetIdleState();
      });

      startedAt.current = Date.now();
      setElapsedMs(0);
      timerHandle.current = setInterval(() => {
        if (startedAt.current != null) {
          setElapsedMs(Date.now() - startedAt.current);
        }
      }, 50);
      setRecordingState('recording');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not start recording.';
      // eslint-disable-next-line no-console
      console.warn('[useCameraRecorder] start error:', msg);
      setError(msg);
      recorderRef.current = null;
      adjustmentsSnapshot.current = null;
      setRecordingState('idle');
    } finally {
      inFlight.current = false;
    }
  }, [recordingState, videoOutput, adjustments, handleFinished, resetIdleState]);

  const stopRecording = useCallback(async () => {
    if (recordingState !== 'recording') return;
    if (recorderRef.current == null) return;
    setRecordingState('stopping');
    mark(MARKS.RECORDING_STOP);
    try {
      await recorderRef.current.stopRecording();
      // 'processing' / 'saving' transitions happen inside handleFinished.
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Stop failed.';
      // eslint-disable-next-line no-console
      console.warn('[useCameraRecorder] stop error:', msg);
      setError(msg);
      resetIdleState();
    }
  }, [recordingState, resetIdleState]);

  const clearLastVideo = useCallback(() => {
    setLastVideoUri(null);
  }, []);

  return {
    videoOutput,
    recordingState,
    elapsedMs,
    processProgress,
    lastVideoUri,
    error,
    startRecording,
    stopRecording,
    clearLastVideo,
  };
}
