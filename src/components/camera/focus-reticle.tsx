// ─── focus-reticle ─────────────────────────────────────────────────────────
// P4 / T2.1 — yellow square reticle around the tap-to-focus point. Fades
// in on focus point set, fades out 1.5s later.
//
// 80×80 outline, 2pt accent stroke, no fill. Centered on the focus point.
// Reduce Motion: opacity-only fade (no scale).

import React from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '../../constants/theme';
import type { FocusPoint } from '../../hooks/use-camera-controls';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

// ─── Constants ───────────────────────────────────────────────────────────────

const RETICLE_SIZE = 80;
const FADE_IN_MS = 180;
const HOLD_MS = 1100;
const FADE_OUT_MS = 250;

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  point: FocusPoint | null;
  onClear: () => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function FocusReticle({
  point,
  onClear,
}: Props): React.ReactElement | null {
  const opacity = useSharedValue(0);
  const scale = useSharedValue(1.4);
  const reduceMotion = useReduceMotion();

  React.useEffect(() => {
    if (point == null) {
      opacity.value = withTiming(0, { duration: FADE_OUT_MS });
      return undefined;
    }
    if (reduceMotion) {
      opacity.value = withTiming(1, { duration: FADE_IN_MS });
    } else {
      scale.value = 1.4;
      opacity.value = withTiming(1, { duration: FADE_IN_MS });
      scale.value = withTiming(1, { duration: FADE_IN_MS });
    }
    AccessibilityInfo.announceForAccessibility('Focus set');
    const t = setTimeout(() => {
      onClear();
    }, HOLD_MS + FADE_OUT_MS);
    return () => clearTimeout(t);
  }, [point, reduceMotion, opacity, scale, onClear]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: reduceMotion ? 1 : scale.value }],
  }));

  if (point == null) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        style={[
          styles.reticle,
          {
            top: point.y - RETICLE_SIZE / 2,
            left: point.x - RETICLE_SIZE / 2,
          },
          animatedStyle,
        ]}
      />
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  reticle: {
    position: 'absolute',
    width: RETICLE_SIZE,
    height: RETICLE_SIZE,
    borderWidth: 2,
    borderColor: COLORS.accent,
    backgroundColor: 'transparent',
  },
});
