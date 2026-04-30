// ─── SkiaImageRenderer ──────────────────────────────────────────────────────
// Editor preview using the proven <Group layer={paint}> + paint.setImageFilter
// pattern. The full v1.3 SkSL pipeline (ColorMatrix + Tone Curve + HSL +
// Split Toning) is wrapped in an SkImageFilter and attached to the paint —
// the same composition model `<ColorMatrix>` uses, just with our runtime
// effect instead of a built-in matrix filter.
//
// Why this pattern: in `@shopify/react-native-skia@2.6.2`, putting
// `<RuntimeShader>` (the shader-style runtime effect node) as a child of
// `<Image>` does NOT reliably render the underlying photo on iPhone — the
// image goes blank. `<Image>`-as-a-source + paint-level ImageFilter is the
// canonical way Skia composes: it round-trips through the same code path
// the built-in `<ColorMatrix>` uses (both are paint-attached filters). The
// preview now matches the saved-photo output 1:1 (same SkSL effect runs in
// both paths via `getColorImageFilter`).

import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import {
  Canvas,
  Image,
  useImage,
  Fill,
  Group,
  rect,
  Skia,
  type SkPaint,
} from '@shopify/react-native-skia';
import { ImageAdjustments } from '../../types';
import {
  getGrainOpacity,
  getVignetteOpacity,
} from '../../services/colorMatrix';
import { getColorImageFilter } from '../../services/color-shader';
import { COLORS } from '../../constants/theme';

interface Props {
  imageUri: string;
  adjustments: ImageAdjustments;
  isComparing: boolean;
  width: number;
  height: number;
}

/**
 * Build a paint with the v1.3 runtime ImageFilter attached. The paint is
 * memoised on `adjustments` reference equality — `useEditorState` already
 * creates a new object per change, so this is a tight cache key.
 */
function useColorFilterPaint(adjustments: ImageAdjustments): SkPaint {
  return useMemo(() => {
    const paint = Skia.Paint();
    paint.setImageFilter(getColorImageFilter(adjustments));
    return paint;
  }, [adjustments]);
}

export function SkiaImageRenderer({
  imageUri,
  adjustments,
  isComparing,
  width,
  height,
}: Props) {
  const image = useImage(imageUri);
  const filterPaint = useColorFilterPaint(adjustments);
  const grainOpacity = useMemo(() => getGrainOpacity(adjustments), [adjustments]);
  const vignetteOpacity = useMemo(() => getVignetteOpacity(adjustments), [adjustments]);

  if (!image) {
    return <View style={[{ width, height }, styles.loading]} />;
  }

  // Contain-fit math.
  const imgW = image.width();
  const imgH = image.height();
  const scale = Math.min(width / imgW, height / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const offsetX = (width - drawW) / 2;
  const offsetY = (height - drawH) / 2;

  // Compare-mode clip rects.
  const leftClip  = rect(0,         0, width / 2, height);
  const rightClip = rect(width / 2, 0, width / 2, height);

  return (
    <View style={{ width, height, backgroundColor: COLORS.background }}>
      <Canvas style={{ width, height }}>

        {isComparing ? (
          <>
            {/* LEFT — original, no filter */}
            <Group clip={leftClip}>
              <Image
                image={image}
                x={offsetX}
                y={offsetY}
                width={drawW}
                height={drawH}
                fit="contain"
              />
            </Group>

            {/* RIGHT — full v1.3 pipeline via runtime ImageFilter on a layer */}
            <Group clip={rightClip}>
              <Group layer={filterPaint}>
                <Image
                  image={image}
                  x={offsetX}
                  y={offsetY}
                  width={drawW}
                  height={drawH}
                  fit="contain"
                />
              </Group>
            </Group>

            <Fill
              color="rgba(201,169,110,1)"
              clip={rect(width / 2 - 1, 0, 2, height)}
            />
          </>
        ) : (
          <>
            {/* Full image — full v1.3 pipeline via runtime ImageFilter */}
            <Group layer={filterPaint}>
              <Image
                image={image}
                x={offsetX}
                y={offsetY}
                width={drawW}
                height={drawH}
                fit="contain"
              />
            </Group>

            {vignetteOpacity > 0 && (
              <>
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.55).toFixed(2)})`}
                  clip={rect(0, 0, width, height * 0.22)} />
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.55).toFixed(2)})`}
                  clip={rect(0, height * 0.78, width, height * 0.22)} />
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.4).toFixed(2)})`}
                  clip={rect(0, 0, width * 0.15, height)} />
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.4).toFixed(2)})`}
                  clip={rect(width * 0.85, 0, width * 0.15, height)} />
              </>
            )}

            {grainOpacity > 0 && (
              <Fill color={`rgba(110,95,75,${(grainOpacity * 0.13).toFixed(2)})`} />
            )}
          </>
        )}

      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    backgroundColor: '#1A1A1A',
  },
});
