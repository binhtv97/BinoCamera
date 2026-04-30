// ─── use-camera-capture ──────────────────────────────────────────────────────
// P3 capture pipeline. Pipeline body lives in services/capture-pipeline.ts;
// this hook owns photoOutput + single-flight + perf marks + React state + the
// v1.1 settings wiring (jpegQuality / exifMode / relimitedRePrompt).
// R3 INVARIANT: ColorMatrix snapshotted at CAPTURE_START so mid-capture preset
// cycling never alters the in-flight grade.

import { useCallback, useRef, useState } from 'react';
import * as MediaLibrary from 'expo-media-library';
import {
  usePhotoOutput,
  type CameraPhotoOutput,
  type FlashMode,
} from 'react-native-vision-camera';
import type { SharedValue } from 'react-native-reanimated';
import { mark, MARKS, logSummary, resetMarks } from '../services/perf-marks';
import {
  gradeAndEncodeJpeg,
  applyExifOrFallback,
  cleanupCapture,
} from '../services/capture-pipeline';
import type { ExifPolicyMode } from '../services/exif-pipeline';

// T4 NOTE — Limited Library + writeOnly: the iOS Add-only sheet does NOT
// include a "Selected Photos" option, so for writeOnly requests
// accessPrivileges should be 'all' | 'none'. We still defensively check it
// and, on opt-in via relimitedRePrompt, fire presentPermissionsPickerAsync
// once per session. No-op when user already has full access.

export interface UseCameraCaptureInput {
  colorMatrix: SharedValue<readonly number[]>;
  selectedPresetId: string;
  /** v1.1 setting — JPEG encode quality 70-100. Defaults to 92. */
  jpegQuality?: number;
  /** v1.1 setting — 'preserve' (default v1.0) | 'minimal'. */
  exifMode?: ExifPolicyMode;
  /** v1.1 setting — re-prompt MediaLibrary picker when granted as 'limited'. */
  relimitedRePrompt?: boolean;
}

export interface CapturePhotoArgs {
  flashMode?: FlashMode;
}

export interface UseCameraCapture {
  photoOutput: CameraPhotoOutput;
  takePhoto: (args?: CapturePhotoArgs) => Promise<void>;
  isCapturing: boolean;
  lastCaptureUri: string | null;
  error: string | null;
  /**
   * Clears `lastCaptureUri` so the post-capture review modal can dismiss
   * without reopening on next render.
   */
  clearLastCapture: () => void;
}

export function useCameraCapture({
  colorMatrix,
  selectedPresetId,
  jpegQuality,
  exifMode,
  relimitedRePrompt = false,
}: UseCameraCaptureInput): UseCameraCapture {
  // JPEG container so the source has native iOS EXIF (datetime, camera, lens,
  // exposure) intact for piexif to read. 'quality' prioritization preserves
  // detail for the Skia decode + grade path.
  const photoOutput = usePhotoOutput({
    containerFormat: 'jpeg',
    qualityPrioritization: 'quality',
  });

  const [isCapturing, setIsCapturing] = useState(false);
  const [lastCaptureUri, setLastCaptureUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // useRef-based single-flight guard avoids the stale-closure race where two
  // rapid shutter taps both pass the isCapturing check before setState flushes.
  const inFlight = useRef(false);
  // T4 — fire the Limited Library re-prompt at most once per session.
  const reprompted = useRef(false);

  const takePhoto = useCallback(async (args?: CapturePhotoArgs) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setIsCapturing(true);
    setError(null);
    resetMarks();
    const flashMode: FlashMode = args?.flashMode ?? 'off';

    // R3 — snapshot the ColorMatrix at shutter press; mid-capture preset
    // changes do not affect this in-flight grade.
    const matrixSnapshot: readonly number[] = [...colorMatrix.value];

    let rawPhotoPath: string | null = null;
    let gradedTmpPath: string | null = null;
    let finalSavedPath: string | null = null;

    try {
      // 1. Capture full-res JPEG (with native iOS EXIF intact via ImageIO)
      mark(MARKS.CAPTURE_START);
      mark(MARKS.SHUTTER_TAP);
      mark(MARKS.TAKE_PHOTO_START);
      const photo = await photoOutput.capturePhoto(
        { flashMode, enableShutterSound: true },
        {},
      );
      try {
        rawPhotoPath = await photo.saveToTemporaryFileAsync();
      } finally {
        photo.dispose();
      }
      mark(MARKS.TAKE_PHOTO_END);
      mark(MARKS.CAPTURE_TAKEN);

      // 2-4. Decode → ColorMatrix → encode → write graded JPEG to cache.
      const graded = await gradeAndEncodeJpeg(
        rawPhotoPath,
        matrixSnapshot,
        jpegQuality,
      );
      gradedTmpPath = graded.gradedTmpPath;

      // 5. Apply @SEC EXIF policy ('preserve' default; 'minimal' v1.1).
      // On failure, falls back to the graded-no-EXIF file (caller never
      // loses the photo to a metadata splice error).
      const exifResult = await applyExifOrFallback(
        gradedTmpPath,
        rawPhotoPath,
        exifMode ?? 'preserve',
      );
      finalSavedPath = exifResult.finalSavedPath;
      const saveCandidatePath = exifResult.saveCandidatePath;
      mark(MARKS.CAPTURE_EXIF_COPIED);

      // 6. Save to Photos library (writeOnly permission per @SEC §1.1).
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (perm.status !== 'granted') {
        throw new Error('Permission to save photos was denied.');
      }
      mark(MARKS.MEDIALIB_SAVE_START);
      await MediaLibrary.saveToLibraryAsync(saveCandidatePath);
      mark(MARKS.MEDIALIB_SAVE_END);
      mark(MARKS.CAPTURE_SAVED);

      // T4 — opt-in Limited Library re-prompt. iOS 14+: if writeOnly request
      // somehow surfaced as 'limited' (Apple's behavior here is undocumented
      // for write-only requests; defensive), fire the system picker once per
      // session. No-op if API unavailable or user is on full access.
      if (
        relimitedRePrompt &&
        !reprompted.current &&
        perm.accessPrivileges === 'limited'
      ) {
        reprompted.current = true;
        try {
          await MediaLibrary.presentPermissionsPickerAsync();
        } catch {
          /* best-effort; user may be on platform without picker */
        }
      }

      setLastCaptureUri(saveCandidatePath);
      logSummary(`capture[${selectedPresetId}]`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Capture failed.';
      // eslint-disable-next-line no-console
      console.warn('[useCameraCapture] capture error:', msg);
      setError(msg);
    } finally {
      cleanupCapture(rawPhotoPath, gradedTmpPath, finalSavedPath);
      inFlight.current = false;
      setIsCapturing(false);
    }
  }, [
    colorMatrix,
    photoOutput,
    selectedPresetId,
    jpegQuality,
    exifMode,
    relimitedRePrompt,
  ]);

  const clearLastCapture = useCallback(() => {
    setLastCaptureUri(null);
  }, []);

  return {
    photoOutput,
    takePhoto,
    isCapturing,
    lastCaptureUri,
    error,
    clearLastCapture,
  };
}
