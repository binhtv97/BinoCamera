// ─── capture-pipeline ────────────────────────────────────────────────────────
// Pure-function steps of the P3 capture pipeline, extracted from
// use-camera-capture.ts so the hook can stay under 200 lines.
//
// Three exports:
//   gradeAndEncodeJpeg(rawJpegUri, matrix, quality) -> { gradedTmpPath }
//   saveWithExif(gradedTmpPath, rawJpegUri, exifMode) -> { savedPath, finalPath|null }
//   cleanupCapture(rawPath, gradedTmpPath, finalPath)
//
// All three are framework-free helpers — no React, no Reanimated. The hook
// composes them around the perf marks, single-flight guard, and React state.

import { File, Paths } from 'expo-file-system';
import {
  ImageFormat,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import { mark, MARKS } from './perf-marks';
import { applyExifPolicy, GRADED_JPEG_QUALITY } from './exif-policy';
import type { ExifPolicyMode } from './exif-pipeline';
import type { ImageAdjustments } from '../types';
import { getColorImageFilterFromGrade } from './color-shader';

function toFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

export interface GradedResult {
  gradedTmpPath: string;
}

/**
 * Decode the raw JPEG, apply the v1.3 color pipeline (ColorMatrix + Tone Curve
 * + HSL + Split Toning) via a SkSL runtime shader on an offscreen Skia surface,
 * encode to JPEG bytes at `quality` (Skia 0-100), and write to a temp file.
 *
 * Accepts EITHER the full `ImageAdjustments` (editor path — exercises every
 * v1.3 stage) OR a flat 20-element ColorMatrix (legacy camera path — only the
 * matrix stage runs, all other stages identity). Both keep R3 invariant.
 *
 * Throws on decode/surface/effect allocation failure. Caller disposes nothing —
 * all intermediates dispose internally.
 */
export async function gradeAndEncodeJpeg(
  rawJpegUri: string,
  grade: ImageAdjustments | readonly number[],
  qualityOverride?: number,
): Promise<GradedResult> {
  let skImage: SkImage | undefined;
  try {
    mark(MARKS.DECODE_START);
    const data = await Skia.Data.fromURI(toFileUri(rawJpegUri));
    const decoded = Skia.Image.MakeImageFromEncoded(data);
    data.dispose();
    if (decoded == null) throw new Error('Failed to decode raw photo');
    skImage = decoded;
    mark(MARKS.DECODE_END);
    mark(MARKS.CAPTURE_DECODED);

    mark(MARKS.DRAW_START);
    const surface = Skia.Surface.MakeOffscreen(skImage.width(), skImage.height());
    if (surface == null) throw new Error('Failed to allocate offscreen Skia surface');
    const canvas = surface.getCanvas();

    // Apply the v1.3 color pipeline as an SkImageFilter on the paint. This
    // composes the same way `<ColorMatrix>` does (paint-attached filter) and
    // is the v2.6.2-correct alternative to `effect.makeColorFilter()` (not
    // exposed on the JSI bridge — see color-shader.ts for details). Drawing
    // the decoded image with this paint applies the full pipeline:
    // ColorMatrix → Tone Curve → HSL → Split Toning.
    const filter = getColorImageFilterFromGrade(grade);
    const paint = Skia.Paint();
    paint.setImageFilter(filter);
    canvas.drawImage(skImage, 0, 0, paint);
    surface.flush();
    mark(MARKS.DRAW_END);

    mark(MARKS.ENCODE_START);
    const snapshot = surface.makeImageSnapshot();
    const skiaQuality =
      typeof qualityOverride === 'number' &&
      qualityOverride >= 70 &&
      qualityOverride <= 100
        ? qualityOverride
        : GRADED_JPEG_QUALITY * 100;
    const jpegBytes = snapshot.encodeToBytes(ImageFormat.JPEG, skiaQuality);
    snapshot.dispose();
    surface.dispose();
    mark(MARKS.ENCODE_END);

    mark(MARKS.FS_WRITE_START);
    const gradedFile = new File(
      Paths.cache,
      `binocamera_capture_${Date.now()}.jpg`,
    );
    gradedFile.create({ overwrite: true });
    gradedFile.write(jpegBytes);
    mark(MARKS.FS_WRITE_END);
    mark(MARKS.CAPTURE_GRADED);

    return { gradedTmpPath: gradedFile.uri };
  } finally {
    skImage?.dispose();
  }
}

export interface ExifSaveResult {
  /** Path that should be passed to MediaLibrary.saveToLibraryAsync. */
  saveCandidatePath: string;
  /** Final path with EXIF embedded, or null if EXIF inject failed. */
  finalSavedPath: string | null;
}

/**
 * Run the EXIF policy step. On failure, log + fall back to the graded-no-EXIF
 * file so the user never loses their photo to a metadata splice error.
 */
export async function applyExifOrFallback(
  gradedTmpPath: string,
  rawJpegUri: string,
  exifMode: ExifPolicyMode,
): Promise<ExifSaveResult> {
  try {
    const finalSavedPath = await applyExifPolicy(gradedTmpPath, rawJpegUri, {
      mode: exifMode,
    });
    return { saveCandidatePath: finalSavedPath, finalSavedPath };
  } catch (exifErr) {
    // eslint-disable-next-line no-console
    console.warn(
      '[capture-pipeline] EXIF inject failed, saving graded-no-EXIF:',
      exifErr instanceof Error ? exifErr.message : exifErr,
    );
    return { saveCandidatePath: gradedTmpPath, finalSavedPath: null };
  }
}

/**
 * Best-effort delete of the raw source + the graded-no-EXIF intermediate.
 * Caller keeps the saved-to-library file alone (PhotoKit may still be reading
 * it; iOS jetsam cleans cache eventually).
 */
export function cleanupCapture(
  rawPath: string | null,
  gradedTmpPath: string | null,
  finalSavedPath: string | null,
): void {
  try {
    if (rawPath != null) {
      const f = new File(toFileUri(rawPath));
      if (f.exists) f.delete();
    }
  } catch {
    /* best-effort */
  }
  try {
    if (gradedTmpPath != null && gradedTmpPath !== finalSavedPath) {
      const f = new File(gradedTmpPath);
      if (f.exists) f.delete();
    }
  } catch {
    /* best-effort */
  }
}
