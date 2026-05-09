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
  type SkCanvas,
  type SkImage,
} from '@shopify/react-native-skia';
import { mark, MARKS } from './perf-marks';
import { applyExifPolicy, GRADED_JPEG_QUALITY } from './exif-policy';
import type { ExifPolicyMode } from './exif-pipeline';
import type { ImageAdjustments } from '../types';
import { getColorImageFilterFromGrade } from './color-shader';

// Bake EXIF orientation into the canvas transform so graded pixels are
// upright in the output JPEG. Output dimensions for cases 5–8 swap W↔H
// (caller's responsibility — see gradeAndEncodeJpeg). Cases 2/4/5/7 are
// mirrored variants — rare on iPhone main camera but handled for correctness.
function applyOrientationTransform(
  canvas: SkCanvas,
  orientation: number,
  w: number,
  h: number,
): void {
  switch (orientation) {
    case 1:
      return;
    case 2: // mirror horizontal
      canvas.translate(w, 0);
      canvas.scale(-1, 1);
      return;
    case 3: // 180°
      canvas.translate(w, h);
      canvas.rotate(180, 0, 0);
      return;
    case 4: // mirror vertical
      canvas.translate(0, h);
      canvas.scale(1, -1);
      return;
    case 5: // transpose (mirror H + 90° CW)
      canvas.rotate(90, 0, 0);
      canvas.scale(1, -1);
      return;
    case 6: // 90° CW (most common — portrait phone)
      canvas.translate(h, 0);
      canvas.rotate(90, 0, 0);
      return;
    case 7: // transverse (mirror V + 90° CW)
      canvas.translate(h, w);
      canvas.rotate(90, 0, 0);
      canvas.scale(1, -1);
      return;
    case 8: // 90° CCW
      canvas.translate(0, w);
      canvas.rotate(-90, 0, 0);
      return;
    default:
      return;
  }
}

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
  orientation: number = 1,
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
    const sw = skImage.width();
    const sh = skImage.height();
    // vision-camera-skia pre-rotates pixels to match device orientation when
    // saving — so a portrait phone yields a portrait-pixel JPEG (sw<sh) even
    // though `photo.orientation === 'right'`. Detect that and skip baking.
    // Bake only when source dims contradict the expected display orientation
    // (rare path: external pipelines that hand us sensor-native landscape).
    const wantsPortrait = orientation === 6 || orientation === 8;
    const wantsLandscape = orientation === 1 || orientation === 3;
    const srcIsLandscape = sw > sh;
    const srcIsPortrait = sh > sw;
    const alreadyOriented =
      (wantsPortrait && srcIsPortrait) ||
      (wantsLandscape && srcIsLandscape) ||
      orientation < 1 || orientation > 8;
    const effectiveOrientation = alreadyOriented ? 1 : orientation;
    const swapDims = effectiveOrientation >= 5 && effectiveOrientation <= 8;
    const outW = swapDims ? sh : sw;
    const outH = swapDims ? sw : sh;

    const surface = Skia.Surface.MakeOffscreen(outW, outH);
    if (surface == null) throw new Error('Failed to allocate offscreen Skia surface');
    const canvas = surface.getCanvas();
    applyOrientationTransform(canvas, effectiveOrientation, sw, sh);

    // Color filter via SkImageFilter — when no spatial transform is applied
    // (effectiveOrientation === 1), filter and canvas don't fight. With
    // identity transform the ImageFilter pipeline behaves as expected.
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
