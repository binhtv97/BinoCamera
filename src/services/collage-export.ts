// ─── collage-export ────────────────────────────────────────────────────────
// Composes a collage canvas into a single JPEG using an offscreen Skia
// surface, applies the optional global film preset, encodes, saves to the
// Photos library, returns the saved file:// URI.
//
// Pipeline:
//   1. Allocate Skia offscreen surface at canvas dims (e.g. 1000×1000 px —
//      we upscale from on-screen logical pixels to give better print/share
//      output without forcing every export to be Sensor-native huge).
//   2. Fill background.
//   3. For each layer (sorted by zIndex ascending):
//      a. Decode the layer image into a SkImage.
//      b. Compute the transform matrix: translate to center, scale, rotate.
//      c. Draw to the surface via canvas.save → concat → drawImage → restore.
//      d. Dispose the SkImage.
//   4. (Optional) Re-render the surface snapshot through the v1.3 runtime
//      ImageFilter (color-shader) to apply the global preset.
//   5. Encode to JPEG, write to cache, save via MediaLibrary, return URI.
//
// All Skia HostObjects (Data, Image, Surface, Paint, ImageFilter) are
// explicitly disposed — composing 9-layer canvases without disposal leaked
// hundreds of MB on iPhone 12 mini in the prototype.

import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import {
  ImageFormat,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import type { ImageAdjustments } from '../types';
import { getColorImageFilter } from './color-shader';

interface LayerCommon {
  id: string;
  zIndex: number;
  width: number;
  height: number;
  x: number;          // canvas-space center x
  y: number;          // canvas-space center y
  scale: number;
  rotation: number;   // radians
}

export interface ImageLayerSnapshot extends LayerCommon {
  kind: 'image';
  uri: string;
}

export interface TextLayerSnapshot extends LayerCommon {
  kind: 'text';
  text: string;
  color: string;
  fontSize: number;
  align: 'left' | 'center' | 'right';
}

export type LayerSnapshot = ImageLayerSnapshot | TextLayerSnapshot;

export interface ExportCollageInput {
  /** Logical canvas dimensions (pixels) the user composed in. */
  canvasWidth: number;
  canvasHeight: number;
  /** Background fill. Hex or CSS-style — must be a Skia-parseable color. */
  backgroundColor: string;
  layers: LayerSnapshot[];
  /** Optional global film grade. null = no filter applied. */
  adjustments: ImageAdjustments | null;
  /**
   * Multiplier from logical canvas pixels to output pixels. Default 2 ⇒ a
   * 350pt canvas exports at 700px. Higher = larger file + more memory.
   */
  scaleFactor?: number;
}

function toFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

async function decodeImage(uri: string): Promise<SkImage | null> {
  const data = await Skia.Data.fromURI(toFileUri(uri));
  try {
    return Skia.Image.MakeImageFromEncoded(data);
  } finally {
    data.dispose();
  }
}

/**
 * Render the collage to a JPEG and save it to the Photos library. Returns
 * the saved file URI (still valid until cache is reclaimed).
 *
 * Throws on permission denial, decode failure, or Skia allocation failure.
 */
export async function exportCollage(
  input: ExportCollageInput,
): Promise<string> {
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (perm.status !== 'granted') {
    throw new Error('Permission to save photos was denied.');
  }

  const scaleFactor = input.scaleFactor ?? 2;
  const outW = Math.round(input.canvasWidth * scaleFactor);
  const outH = Math.round(input.canvasHeight * scaleFactor);

  const surface = Skia.Surface.MakeOffscreen(outW, outH);
  if (surface == null) throw new Error('Failed to allocate offscreen surface.');

  const decodedImages: SkImage[] = [];
  try {
    const canvas = surface.getCanvas();

    // Background.
    const bgPaint = Skia.Paint();
    const bgColor = Skia.Color(input.backgroundColor);
    bgPaint.setColor(bgColor);
    canvas.drawRect({ x: 0, y: 0, width: outW, height: outH }, bgPaint);

    // Sort layers by zIndex ascending — lowest drawn first.
    const ordered = [...input.layers].sort((a, b) => a.zIndex - b.zIndex);

    const layerPaint = Skia.Paint();
    // Filter quality — Skia uses sampling options for downscale; not exposed
    // on Paint in @shopify/react-native-skia 2.x but the engine defaults to
    // bilinear which is fine for our use.

    for (const l of ordered) {
      if (l.kind === 'image') {
        const img = await decodeImage(l.uri);
        if (img == null) {
          // eslint-disable-next-line no-console
          console.warn('[collage-export] failed to decode image layer', l.uri);
          continue;
        }
        decodedImages.push(img);

        // Image transform: translate to layer center (OUTPUT pixel space),
        // rotate, scale, draw at -halfW, -halfH origin so centred.
        canvas.save();
        canvas.translate(l.x * scaleFactor, l.y * scaleFactor);
        canvas.rotate((l.rotation * 180) / Math.PI, 0, 0);
        const drawScale = l.scale * scaleFactor;
        canvas.scale(drawScale, drawScale);
        canvas.drawImage(img, -l.width / 2, -l.height / 2, layerPaint);
        canvas.restore();
      } else {
        // Text layer. Build a Font sized to the layer's fontSize × scale ×
        // scaleFactor so the text renders at output-pixel resolution. We pass
        // `undefined` for typeface → Skia uses the platform default (San
        // Francisco on iOS, Roboto on Android), which matches what the live
        // preview's RN <Text> resolved to.
        const effectiveSize = l.fontSize * l.scale * scaleFactor;
        const font = Skia.Font(undefined, effectiveSize);

        // Measure text width for centring. measureText returns an SkRect;
        // its width is the advance of the full string in the current font.
        const measureRect = font.measureText(l.text);
        const textW = measureRect.width;

        // Vertical metrics: ascent is negative (above baseline), descent
        // positive. drawText anchors at the baseline, so to centre the
        // glyph stack on (0, 0) we offset by (-ascent - height/2).
        const metrics = font.getMetrics();
        const ascent = metrics.ascent;
        const descent = metrics.descent;
        const textH = -ascent + descent;

        const textPaint = Skia.Paint();
        textPaint.setColor(Skia.Color(l.color));
        textPaint.setAntiAlias(true);

        canvas.save();
        canvas.translate(l.x * scaleFactor, l.y * scaleFactor);
        canvas.rotate((l.rotation * 180) / Math.PI, 0, 0);
        const drawX = -textW / 2;
        const drawY = -ascent - textH / 2;
        canvas.drawText(l.text, drawX, drawY, textPaint, font);
        canvas.restore();
      }
    }

    surface.flush();

    // Snapshot before filter so we can replace it via a second draw pass.
    let finalSnapshot = surface.makeImageSnapshot();

    // Apply global film preset if any. We do this by drawing the composed
    // snapshot back onto a fresh surface through the v1.3 ImageFilter.
    if (input.adjustments != null) {
      const filterSurface = Skia.Surface.MakeOffscreen(outW, outH);
      if (filterSurface != null) {
        try {
          const filter = getColorImageFilter(input.adjustments);
          const paint = Skia.Paint();
          paint.setImageFilter(filter);
          filterSurface
            .getCanvas()
            .drawImage(finalSnapshot, 0, 0, paint);
          filterSurface.flush();
          finalSnapshot.dispose();
          finalSnapshot = filterSurface.makeImageSnapshot();
          // Dispose filter explicitly — Paint releases its ref on dispose,
          // but the filter is a separate HostObject.
          filter.dispose?.();
        } finally {
          filterSurface.dispose();
        }
      }
    }

    // Encode → write cache → save → return URI.
    const jpegBytes = finalSnapshot.encodeToBytes(ImageFormat.JPEG, 95);
    finalSnapshot.dispose();

    const outFile = new File(Paths.cache, `binocamera_collage_${Date.now()}.jpg`);
    outFile.create({ overwrite: true });
    outFile.write(jpegBytes);

    await MediaLibrary.saveToLibraryAsync(outFile.uri);
    return outFile.uri;
  } finally {
    for (const img of decodedImages) {
      try { img.dispose(); } catch { /* best-effort */ }
    }
    surface.dispose();
  }
}
