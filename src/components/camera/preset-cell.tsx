// ─── preset-cell ────────────────────────────────────────────────────────────
// One cell in the preset strip. Renders the SHARED preset-sample.jpg via
// Skia <Canvas> + <Image> + <ColorMatrix> filter — no pre-baked PNG thumbs.
// (R3 invariant: thumbnails go through the SAME buildColorMatrix as preview
// + capture.)
//
// v1.1 additions:
//   - Heart toggle (top-right, 18pt, accent when favorited).
//   - Long-press on a custom preset → confirm delete via system Alert.
//   - Active cell scale + ring; Reduce Motion suppresses the scale.

import React from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Canvas,
  ColorMatrix,
  Image,
  useImage,
} from '@shopify/react-native-skia';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { buildColorMatrix } from '../../services/colorMatrix';
import { useReduceMotion } from '../../hooks/use-reduce-motion';
import { SkiaIcon } from '../ui/skia-icon';
import type { FilmPreset } from '../../types';

interface Props {
  preset: FilmPreset;
  isActive: boolean;
  isFavorite: boolean;
  isCustom: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
  onDeleteCustom?: () => void;
  cellWidth: number;
  thumbSize: number;
}

const SAMPLE_SOURCE = require('../../../assets/preset-sample.jpg');

export function PresetCell({
  preset,
  isActive,
  isFavorite,
  isCustom,
  onPress,
  onToggleFavorite,
  onDeleteCustom,
  cellWidth,
  thumbSize,
}: Props): React.ReactElement {
  const sample = useImage(SAMPLE_SOURCE);

  const matrix = React.useMemo(
    () => buildColorMatrix(preset.adjustments),
    [preset.adjustments],
  );

  const reduceMotion = useReduceMotion();

  const wrapperStyle = [styles.cellWrap, { width: cellWidth }];

  const thumbStyle = [
    styles.thumb,
    { width: thumbSize, height: thumbSize },
    isActive && styles.thumbActiveRing,
    isActive && !reduceMotion && styles.thumbActiveScale,
    isActive && reduceMotion && styles.thumbActiveOpacityFlash,
  ];

  const handleLongPress = React.useCallback(() => {
    if (!isCustom || onDeleteCustom == null) return;
    Alert.alert(
      'Delete preset?',
      `Remove "${preset.name}" from your custom presets. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: onDeleteCustom },
      ],
    );
  }, [isCustom, onDeleteCustom, preset.name]);

  return (
    <View style={wrapperStyle}>
      <TouchableOpacity
        onPress={onPress}
        onLongPress={isCustom ? handleLongPress : undefined}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={preset.name}
        accessibilityHint={
          isCustom
            ? 'Double tap to apply, long press to delete'
            : 'Double tap to apply'
        }
        accessibilityState={{ selected: isActive }}
      >
        <View style={thumbStyle}>
          <Canvas style={{ width: thumbSize, height: thumbSize }}>
            <Image
              image={sample}
              x={0}
              y={0}
              width={thumbSize}
              height={thumbSize}
              fit="cover"
            >
              <ColorMatrix matrix={matrix} />
            </Image>
          </Canvas>

          {/* Heart toggle — absolute top-right. Hit target padded to 30pt
              so users don't accidentally tap the cell when aiming for it. */}
          <TouchableOpacity
            style={styles.heart}
            onPress={onToggleFavorite}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={
              isFavorite
                ? `Unfavorite ${preset.name}`
                : `Favorite ${preset.name}`
            }
            accessibilityHint="Toggle favorite"
            accessibilityState={{ selected: isFavorite }}
          >
            <SkiaIcon
              name={isFavorite ? 'HeartOn' : 'HeartOff'}
              size={14}
              color={isFavorite ? COLORS.accent : COLORS.textPrimary}
              strokeWidth={isFavorite ? 2.4 : 1.5}
            />
          </TouchableOpacity>
        </View>
        <Text
          style={[styles.label, isActive && styles.labelActive]}
          numberOfLines={1}
        >
          {preset.name}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  cellWrap: {
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  thumb: {
    borderRadius: BORDER_RADIUS.md,
    overflow: 'hidden',
    backgroundColor: COLORS.surface,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbActiveRing: {
    borderColor: COLORS.accent,
  },
  thumbActiveScale: {
    transform: [{ scale: 1.1 }],
  },
  thumbActiveOpacityFlash: {
    opacity: 1,
  },
  heart: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 10, 10, 0.6)',
    borderRadius: BORDER_RADIUS.full,
  },
  label: {
    color: COLORS.textMuted,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginTop: SPACING.xs,
    maxWidth: 76,
  },
  labelActive: {
    color: COLORS.accent,
  },
});
