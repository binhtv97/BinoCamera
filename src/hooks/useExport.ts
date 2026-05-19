import { useCallback, useState } from 'react';
import * as MediaLibrary from 'expo-media-library';
import { File, Paths } from 'expo-file-system';
import { ImageAdjustments } from '../types';
import {
  gradeAndEncodeJpeg,
  applyExifOrFallback,
  cleanupCapture,
} from '../services/capture-pipeline';
import { useSettings } from './use-settings';

// ─── useExport ───────────────────────────────────────────────────────────────
// Saves the edited image to the device's camera roll. When `adjustments` is
// provided, runs the same grade-and-encode pipeline as the camera capture
// path so the saved JPEG matches the on-screen Skia preview pixel-for-pixel
// (R3 invariant). EXIF from the source is round-tripped through piexifjs
// using the user's exifMode setting.
//
// Backward-compat: calling `exportImage(uri)` with no adjustments still works
// (legacy path — copies bytes through cache then saves).
//
// Share-out: `afterSave` runs between `MediaLibrary.saveToLibraryAsync` and
// the cache cleanup, giving callers a window where the graded JPEG is still
// on disk + already in the user's Photos library. Use it to trigger an iOS
// share sheet. Cleanup waits for the callback to resolve.

export interface ExportOptions {
  /**
   * Optional callback invoked AFTER the file has been saved to the Photos
   * library but BEFORE the cache cleanup runs. The savedUri is a valid
   * `file://...` path the callback may use for further IO (e.g. Share API).
   * Cleanup waits for this to resolve, so the file is guaranteed to exist
   * for the duration of the callback.
   */
  afterSave?: (savedUri: string) => Promise<void> | void;
}

export function useExport() {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);
  const settings = useSettings();

  const exportImage = useCallback(
    async (
      uri: string,
      adjustments?: ImageAdjustments,
      options: ExportOptions = {},
    ): Promise<boolean> => {
      setExportError(null);
      setExportSuccess(false);
      setIsExporting(true);

      let gradedTmpPath: string | null = null;
      let finalSavedPath: string | null = null;

      try {
        const { status } = await MediaLibrary.requestPermissionsAsync(true);
        if (status !== 'granted') {
          setExportError('Permission to save photos was denied.');
          return false;
        }

        let saveCandidatePath: string;

        if (adjustments) {
          // Grade pipeline: decode source → offscreen Skia surface → SkSL
          // runtime shader (ColorMatrix + ToneCurve + HSL + SplitTone) →
          // encode JPEG → write temp → EXIF round-trip → save.
          const graded = await gradeAndEncodeJpeg(
            uri,
            adjustments,
            settings.jpegQuality,
          );
          gradedTmpPath = graded.gradedTmpPath;

          const exif = await applyExifOrFallback(
            graded.gradedTmpPath,
            uri,
            settings.exifMode,
          );
          saveCandidatePath = exif.saveCandidatePath;
          finalSavedPath = exif.finalSavedPath;
        } else {
          // Legacy passthrough: copy bytes verbatim.
          const dest = new File(Paths.cache, `binocamera_${Date.now()}.jpg`);
          new File(uri).copy(dest);
          saveCandidatePath = dest.uri;
        }

        await MediaLibrary.saveToLibraryAsync(saveCandidatePath);
        setExportSuccess(true);

        // afterSave hook runs while saveCandidatePath is still on disk — Share
        // sheet, upload to another service, etc. Errors are swallowed: the
        // photo IS already in the library, so the export is a success even if
        // the share leg fails. Caller's onShare callback handles its own UI.
        if (options.afterSave) {
          try {
            await options.afterSave(saveCandidatePath);
          } catch (afterErr) {
            // eslint-disable-next-line no-console
            console.warn('[useExport] afterSave hook failed:', afterErr);
          }
        }

        return true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to save image.';
        // eslint-disable-next-line no-console
        console.warn('[useExport] export error:', msg);
        setExportError(msg);
        return false;
      } finally {
        // Best-effort cleanup of cache intermediates (never delete final
        // until PhotoKit finishes ingest — handled by cleanupCapture).
        cleanupCapture(null, gradedTmpPath, finalSavedPath);
        setIsExporting(false);
      }
    },
    [settings.exifMode, settings.jpegQuality],
  );

  return { exportImage, isExporting, exportError, exportSuccess };
}
