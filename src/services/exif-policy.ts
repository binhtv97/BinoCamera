// ─── exif-policy ─────────────────────────────────────────────────────────────
// EXIF preservation: piexifjs + JPEG-direct capture. Resolves SEC-FU-1.
//
// SEC §3 mandate (sec-permission-review.md):
//   PRESERVED: DateTimeOriginal, DateTime, Make, Model, LensMake, LensModel,
//              FNumber, ExposureTime, ISOSpeedRatings, FocalLength,
//              WhiteBalance, Flash, Orientation
//   STRIPPED:  GPSLatitude, GPSLongitude, GPSAltitude, GPSTimeStamp,
//              GPSDateStamp, any other GPS* tag; UserComment / MakerNote
//   OVERWRITE: Software = "BinoCamera 1.0"
//
// PIPELINE (v1.1, SEC-FU-1 closed):
//   1. Vision-camera 5 captures full-res JPEG with native iOS EXIF intact
//      (containerFormat: 'jpeg' on usePhotoOutput; AVFoundation embeds EXIF
//      via ImageIO; no HEIC→JPEG conversion needed).
//   2. Skia decodes that JPEG → offscreen ColorMatrix → encodeToBytes('jpeg')
//      → write to cache. Result: graded JPEG bytes, NO EXIF (Skia strips it).
//   3. (this module) Extract EXIF from source JPEG via piexifjs.load, apply
//      @SEC policy (strip GPS / overwrite Software), inject into graded JPEG
//      via piexifjs.insert, write final-with-EXIF to a fresh cache file.
//   4. (caller) Save final-with-EXIF to Photos library, cleanup intermediates.
//
// Source-level GPS strip is enforced upstream by vision-camera plugin
// `enableLocation: false` in app.json (CoreLocation never linked). The
// pipeline applies a defense-in-depth GPS wipe regardless (cheap insurance
// against future regressions).
//
// SINGLE INTEGRATION POINT: callers (use-camera-capture.ts) only see
// `applyExifPolicy(sourcePath, gradedPath) → finalPath`. Future EXIF tweaks
// land in exif-pipeline.ts without touching the hook.

import { File, Paths } from 'expo-file-system';
import {
  extractExif,
  applyPolicyToExif,
  injectExif,
  type ExifPolicyMode,
} from './exif-pipeline';

// JPEG output quality — @FE §4.3 decision: q0.92 graded final (v1.0). v1.1
// users can override per Settings (70-100); the GRADED_JPEG_QUALITY constant
// remains the legacy default for callers that don't pass a quality override.
const DEFAULT_JPEG_QUALITY = 0.92;

export interface ApplyExifPolicyOptions {
  /** 'preserve' (default) | 'minimal' — see exif-pipeline.ExifPolicyMode. */
  mode?: ExifPolicyMode;
}

/**
 * Extract preserved EXIF from `sourceJpegUri`, scrub per @SEC policy, inject
 * onto `gradedJpegUri` bytes, write to a fresh cache file, return its URI.
 *
 * Throws if piexif cannot parse the source EXIF or splice the graded JPEG.
 * The caller (use-camera-capture.ts) wraps this in try/catch and falls back
 * to saving the graded-no-EXIF JPEG so a malformed-EXIF source never costs
 * the user their photo.
 *
 * @param gradedJpegUri file:// URI of the Skia-graded JPEG (no EXIF)
 * @param sourceJpegUri file:// URI of the raw vision-camera JPEG (EXIF source)
 * @param options       optional { mode } — 'preserve' (default) | 'minimal'
 * @returns file:// URI of the final JPEG with policy-applied EXIF embedded
 */
export async function applyExifPolicy(
  gradedJpegUri: string,
  sourceJpegUri: string,
  options: ApplyExifPolicyOptions = {},
): Promise<string> {
  const exif = await extractExif(sourceJpegUri);
  const policed = applyPolicyToExif(exif, options.mode ?? 'preserve');
  const finalFile = new File(
    Paths.cache,
    `binocamera_final_${Date.now()}.jpg`,
  );
  await injectExif(policed, gradedJpegUri, finalFile.uri);
  return finalFile.uri;
}

/** Re-export the legacy JPEG quality constant (v1.0 default). */
export const GRADED_JPEG_QUALITY = DEFAULT_JPEG_QUALITY;
