// ─── crop-service ───────────────────────────────────────────────────────────
// Wraps expo-image-manipulator for the editor's crop + rotate + flip flow.
// One async function: `applyTransform(uri, ops)` → new local file URI.
//
// expo-image-manipulator operations execute in order. We always apply the
// flip + rotate BEFORE crop so the rectangle the user defined relative to
// the displayed (rotated) image maps correctly onto the source pixels.
//
// The resulting file is written to cache; caller is responsible for owning
// its lifecycle (e.g. cleaning up if the user re-crops, similar to
// useImagePicker's HEIC temp cleanup).

import * as ImageManipulator from 'expo-image-manipulator';

export interface CropRectNormalized {
  /** [0..1] — origin x relative to image width AFTER rotation/flip. */
  originX: number;
  /** [0..1] — origin y relative to image height AFTER rotation/flip. */
  originY: number;
  /** [0..1] — width relative to image. */
  width: number;
  /** [0..1] — height relative to image. */
  height: number;
}

export interface TransformOps {
  /** Normalised crop rect ([0..1] coordinates). Omit = no crop. */
  crop?: CropRectNormalized;
  /** Rotation in degrees, multiples of 90. Default = 0. */
  rotateDeg?: 0 | 90 | 180 | 270;
  /** Horizontal flip (mirror left↔right). */
  flipHorizontal?: boolean;
  /** Vertical flip (mirror top↔bottom). */
  flipVertical?: boolean;
}

export interface TransformResult {
  uri: string;
  width: number;
  height: number;
}

/**
 * Apply geometric transforms to a local image. Returns the new file URI +
 * dimensions of the output. Throws on decode failure (caller should
 * try/catch + surface error).
 */
export async function applyTransform(
  sourceUri: string,
  ops: TransformOps,
): Promise<TransformResult> {
  const actions: ImageManipulator.Action[] = [];

  // Apply flips first (in any order — they commute), then rotation.
  // image-manipulator runs actions in array order; queueing flips before
  // rotate means the user's preview transform (which we render with
  // scaleX/scaleY then rotate via CSS) matches the baked pixel result.
  if (ops.flipHorizontal) {
    actions.push({ flip: ImageManipulator.FlipType.Horizontal });
  }
  if (ops.flipVertical) {
    actions.push({ flip: ImageManipulator.FlipType.Vertical });
  }
  if (ops.rotateDeg) {
    actions.push({ rotate: ops.rotateDeg });
  }

  // Crop must be expressed in pixels. We need the post-rotate dimensions to
  // map normalised coords. expo-image-manipulator doesn't tell us the
  // intermediate dims, so we run rotate first to get the new size, then
  // crop in a second pass. Two-pass is fine — both write to cache, the
  // intermediate is short-lived.
  let intermediate: ImageManipulator.ImageResult;
  if (actions.length > 0) {
    intermediate = await ImageManipulator.manipulateAsync(
      sourceUri,
      actions,
      { compress: 1, format: ImageManipulator.SaveFormat.JPEG },
    );
  } else {
    // No rotate / flip — read source dims via a no-op manipulate so we know
    // the pixel dims for the crop math. This is one decode round-trip;
    // alternative would be to read EXIF or Skia, both heavier.
    intermediate = await ImageManipulator.manipulateAsync(
      sourceUri,
      [],
      { compress: 1, format: ImageManipulator.SaveFormat.JPEG },
    );
  }

  if (!ops.crop) {
    return {
      uri: intermediate.uri,
      width: intermediate.width,
      height: intermediate.height,
    };
  }

  const cropPx = {
    originX: Math.max(0, Math.round(ops.crop.originX * intermediate.width)),
    originY: Math.max(0, Math.round(ops.crop.originY * intermediate.height)),
    width:  Math.max(1, Math.round(ops.crop.width  * intermediate.width)),
    height: Math.max(1, Math.round(ops.crop.height * intermediate.height)),
  };
  // Clamp so the crop never extends past the image bounds — image-manipulator
  // throws on out-of-bounds crops.
  cropPx.width  = Math.min(cropPx.width,  intermediate.width  - cropPx.originX);
  cropPx.height = Math.min(cropPx.height, intermediate.height - cropPx.originY);

  const result = await ImageManipulator.manipulateAsync(
    intermediate.uri,
    [{ crop: cropPx }],
    { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG },
  );

  return {
    uri: result.uri,
    width: result.width,
    height: result.height,
  };
}

/**
 * Predefined aspect ratios for the editor crop UI.
 * Width / Height. Use null for "Free" (no constraint).
 */
export type AspectRatio = number | null;

export const ASPECT_RATIOS: ReadonlyArray<{ value: AspectRatio; label: string }> = [
  { value: null,        label: 'Free' },
  { value: 1,           label: '1:1'  },
  { value: 4 / 5,       label: '4:5'  },
  { value: 3 / 4,       label: '3:4'  },
  { value: 16 / 9,      label: '16:9' },
];
