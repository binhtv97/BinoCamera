import { useCallback, useState } from 'react';
import * as MediaLibrary from 'expo-media-library';
import { File, Paths } from 'expo-file-system';
import { ImageAdjustments } from '../types';
import { buildColorMatrix } from '../services/colorMatrix';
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

export function useExport() {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);
  const settings = useSettings();

  const exportImage = useCallback(
    async (uri: string, adjustments?: ImageAdjustments): Promise<boolean> => {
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
          // Grade pipeline: decode source → offscreen Skia surface → ColorMatrix
          // paint → encode JPEG → write temp → EXIF round-trip → save.
          const matrix = buildColorMatrix(adjustments);
          const graded = await gradeAndEncodeJpeg(
            uri,
            matrix,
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
        return true;
      } catch (e) {
        setExportError('Failed to save image.');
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
