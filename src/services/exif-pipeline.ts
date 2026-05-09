// ─── exif-pipeline ───────────────────────────────────────────────────────────
// Pure-JS EXIF extract / policy / inject pipeline using piexifjs (1.0.6) plus
// expo-file-system (v19) base64 helpers. Backs `applyExifPolicy()` so the
// capture hook stays small (<200L) and SEC-FU-1 is closed without a native
// module.
//
// PRESERVED tags  (copied verbatim from source JPEG → graded JPEG):
//   0th  : Make, Model, Orientation, DateTime, XResolution, YResolution,
//          ResolutionUnit, YCbCrPositioning, ExifTag pointer (rebuilt by dump)
//   Exif : DateTimeOriginal, DateTimeDigitized, ExposureTime, FNumber,
//          ISOSpeedRatings, FocalLength, FocalLengthIn35mmFilm, ApertureValue,
//          ShutterSpeedValue, BrightnessValue, MeteringMode, Flash,
//          WhiteBalance, ExposureProgram, ExposureMode, LensMake, LensModel,
//          LensSpecification, ColorSpace, SubSecTimeOriginal, SubSecTime
//   1st  : thumbnail IFD (preserved as-is — small, useful for Photos.app)
// STRIPPED tags:
//   GPS  : entire IFD wiped to {} (defense-in-depth — vision-camera v5
//          location is opt-in via separate Nitro module which we never call,
//          so this should already be empty, but we strip explicitly to make
//          the contract local)
//   Exif.UserComment / Exif.MakerNote : may carry vendor debug strings;
//          stripped per @SEC §3.1.
// OVERWRITTEN tags:
//   0th.Software = "BinoCamera 1.0"  (provenance per @SEC §3.1)
//
// PIEXIFJS DATA-FORMAT CONTRACT (verified against piexif.js source):
//   - load(data) accepts:
//       (a) DataURL: "data:image/jpeg;base64,<b64>"
//       (b) raw binary string starting with \xff\xd8 (JPEG SOI marker)
//       (c) "Exif" prefixed binary string
//     Internally calls atob() to convert (a) → binary string.
//   - dump(exifObj) returns a binary string (the full Exif APP1 segment
//     payload, prefixed with the "Exif\0\0" magic).
//   - insert(exifBinaryStr, jpegStr): same accept-set as load. If input jpeg
//     is DataURL, output is DataURL. If input is binary string, output is
//     binary string.
//
// We use the DataURL path everywhere because expo-file-system v19's
// File.base64() returns the raw base64 payload (no "data:" prefix), so we
// concatenate one prefix and let piexif handle it. RN Hermes provides
// global.atob and global.btoa (since 0.73), which piexifjs needs internally.
//
// MEMORY: a 12 MP iPhone JPEG is ~5 MB binary → ~6.7 MB base64. We hold one
// at a time: the source base64 during extract, then the graded base64 during
// inject. Peak ~14 MB JS heap (load() temporarily holds source binary +
// base64 simultaneously). Acceptable for the L3 capture path.

import { File } from 'expo-file-system';
import piexif from 'piexifjs';

const DATA_URL_PREFIX = 'data:image/jpeg;base64,';
const SOFTWARE_TAG_VALUE = 'BinoCamera 1.0';

/**
 * Read a JPEG from disk and return its parsed EXIF dictionary. Throws if
 * piexif cannot parse (malformed file). Caller catches → fallback to
 * graded-no-EXIF.
 *
 * @param sourceJpegPath file:// URI of the source JPEG (vision-camera output)
 */
export async function extractExif(
  sourceJpegPath: string,
): Promise<piexif.ExifDict> {
  const file = new File(sourceJpegPath);
  // base64() returns raw base64, no DataURL prefix.
  const base64 = await file.base64();
  const dataUrl = DATA_URL_PREFIX + base64;
  // piexif.load handles the atob internally; throws on malformed JPEG.
  return piexif.load(dataUrl);
}

/**
 * Read the EXIF Orientation tag (1-8) from a JPEG. Returns 1 (normal) on any
 * read/parse failure so callers always get a safe default.
 *
 * Used by the capture pipeline to bake sensor-orientation rotation into the
 * graded pixel data — Skia's MakeImageFromEncoded does not auto-apply EXIF
 * orientation, so without this step the graded JPEG keeps landscape sensor
 * pixels and viewers that ignore EXIF (e.g. RN <Image>) display sideways.
 */
export async function extractOrientation(
  sourceJpegPath: string,
): Promise<number> {
  try {
    const exif = await extractExif(sourceJpegPath);
    const o = exif['0th']?.[piexif.ImageIFD.Orientation];
    if (typeof o === 'number' && o >= 1 && o <= 8) return o;
    return 1;
  } catch {
    return 1;
  }
}

/**
 * Apply the @SEC §3 policy to a parsed EXIF dictionary in place AND return
 * the same reference (callers may chain). Mutates `exif` for cheapness — the
 * dict is not shared across captures.
 *
 * `mode = 'preserve'` (default, v1.0 behavior) — keep camera/lens/exposure
 *   metadata; strip only GPS + UserComment/MakerNote; overwrite Software.
 * `mode = 'minimal'` (v1.1 privacy mode) — strip the entire Exif IFD except
 *   DateTimeOriginal; clear GPS; in 0th keep only Orientation + Software
 *   (overwritten). Drops Make/Model/LensMake/LensModel/etc.
 */
export type ExifPolicyMode = 'preserve' | 'minimal';

export function applyPolicyToExif(
  exif: piexif.ExifDict,
  mode: ExifPolicyMode = 'preserve',
): piexif.ExifDict {
  // 1. Strip GPS entirely. Defense-in-depth — should already be empty.
  exif.GPS = {};

  if (mode === 'minimal') {
    // Minimal mode: strip everything from 0th except Orientation, replace
    // Exif IFD with only DateTimeOriginal (if present), drop thumbnail and
    // Interop. Software is overwritten below.
    const orientation = exif['0th']?.[piexif.ImageIFD.Orientation];
    const dateTimeOriginal =
      exif.Exif?.[piexif.ExifIFD.DateTimeOriginal];
    exif['0th'] = {};
    if (orientation != null) {
      exif['0th'][piexif.ImageIFD.Orientation] = orientation;
    }
    exif.Exif = {};
    if (dateTimeOriginal != null) {
      exif.Exif[piexif.ExifIFD.DateTimeOriginal] = dateTimeOriginal;
    }
    delete exif['1st'];
    delete exif.thumbnail;
    delete exif.Interop;
  } else {
    // Preserve mode (v1.0 default): drop only UserComment + MakerNote.
    if (exif.Exif != null) {
      delete exif.Exif[piexif.ExifIFD.UserComment];
      delete exif.Exif[piexif.ExifIFD.MakerNote];
    }
  }

  // Overwrite Software tag (provenance per @SEC §3.1) — both modes.
  if (exif['0th'] == null) exif['0th'] = {};
  exif['0th'][piexif.ImageIFD.Software] = SOFTWARE_TAG_VALUE;

  // Force Orientation = 1 (normal). The capture pipeline bakes the source
  // orientation into the graded pixels, so any non-1 tag here would cause
  // viewers that honor EXIF to double-rotate.
  exif['0th'][piexif.ImageIFD.Orientation] = 1;

  // __DEV__ verification — confirm GPS strip per §3.2.
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    const gpsKeys = Object.keys(exif.GPS ?? {});
    if (gpsKeys.length > 0) {
      // eslint-disable-next-line no-console
      console.warn('[exif-pipeline] GPS keys present after strip:', gpsKeys);
    }
  }

  return exif;
}

/**
 * Re-encode `exif` into its binary form, splice it onto the graded JPEG
 * bytes, and write the result to `outPath`. Throws if piexif refuses the
 * input (malformed graded JPEG, EXIF dump failure).
 *
 * @param exif         policy-applied EXIF dict from applyPolicyToExif()
 * @param gradedJpegPath file:// URI of the Skia-encoded graded JPEG (no EXIF)
 * @param outPath      file:// URI to write the final JPEG with EXIF embedded
 */
export async function injectExif(
  exif: piexif.ExifDict,
  gradedJpegPath: string,
  outPath: string,
): Promise<void> {
  const exifBytes = piexif.dump(exif);
  const gradedFile = new File(gradedJpegPath);
  const gradedBase64 = await gradedFile.base64();
  const gradedDataUrl = DATA_URL_PREFIX + gradedBase64;
  // insert returns a DataURL (because input is DataURL). Strip prefix to get
  // the base64 payload we can write directly.
  const finalDataUrl = piexif.insert(exifBytes, gradedDataUrl);
  const finalBase64 = finalDataUrl.startsWith(DATA_URL_PREFIX)
    ? finalDataUrl.slice(DATA_URL_PREFIX.length)
    : finalDataUrl;
  const outFile = new File(outPath);
  outFile.create({ overwrite: true });
  outFile.write(finalBase64, { encoding: 'base64' });
}
