import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import {
  Canvas,
  Image,
  useImage,
  ColorMatrix,
  Fill,
  Group,
  rect,
  Skia,
} from '@shopify/react-native-skia';
import { ImageAdjustments } from '../../types';
import { buildColorMatrix, getGrainOpacity, getVignetteOpacity } from '../../services/colorMatrix';
import { COLORS } from '../../constants/theme';

interface Props {
  imageUri: string;
  adjustments: ImageAdjustments;
  isComparing: boolean;
  width: number;
  height: number;
}

export function SkiaImageRenderer({
  imageUri,
  adjustments,
  isComparing,
  width,
  height,
}: Props) {
  const image = useImage(imageUri);

  const matrix = useMemo(() => buildColorMatrix(adjustments), [adjustments]);
  const grainOpacity = useMemo(() => getGrainOpacity(adjustments), [adjustments]);
  const vignetteOpacity = useMemo(() => getVignetteOpacity(adjustments), [adjustments]);

  if (!image) {
    return <View style={[{ width, height }, styles.loading]} />;
  }

  // Tính toán kích thước ảnh để fit "contain"
  const imgW = image.width();
  const imgH = image.height();
  const scale = Math.min(width / imgW, height / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const offsetX = (width - drawW) / 2;
  const offsetY = (height - drawH) / 2;

  // Clip rects cho before/after compare
  const leftClip  = rect(0,         0, width / 2, height);
  const rightClip = rect(width / 2, 0, width / 2, height);

  return (
    <View style={{ width, height, backgroundColor: COLORS.background }}>
      <Canvas style={{ width, height }}>

        {isComparing ? (
          <>
            {/* Nửa TRÁI — ảnh gốc không filter */}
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

            {/* Nửa PHẢI — ảnh với ColorMatrix filter */}
            <Group clip={rightClip}>
              <Image
                image={image}
                x={offsetX}
                y={offsetY}
                width={drawW}
                height={drawH}
                fit="contain"
              >
                <ColorMatrix matrix={matrix} />
              </Image>
            </Group>

            {/* Đường kẻ giữa màu vàng */}
            <Fill
              color="rgba(201,169,110,1)"
              clip={rect(width / 2 - 1, 0, 2, height)}
            />
          </>
        ) : (
          <>
            {/* Ảnh đầy đủ với ColorMatrix filter — xử lý pixel thật */}
            <Image
              image={image}
              x={offsetX}
              y={offsetY}
              width={drawW}
              height={drawH}
              fit="contain"
            >
              <ColorMatrix matrix={matrix} />
            </Image>

            {/* Vignette — 4 cạnh tối dần */}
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

            {/* Grain — lớp texture mỏng giả film grain */}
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
