// ─── recording-indicator ─────────────────────────────────────────────────────
// v2.1 — top-center pill: red dot + "REC" + MM:SS elapsed.
// Visible only when recording or stopping. Subtle pulse on the dot
// (Reduce Motion: solid).

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

const REC_RED = '#FF453A';

export type RecordingPillState = 'recording' | 'stopping';

interface Props {
  visible: boolean;
  state: RecordingPillState;
  elapsedMs: number;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RecordingIndicator({
  visible,
  state,
  elapsedMs,
}: Props): React.ReactElement | null {
  const reduceMotion = useReduceMotion();
  const dotOpacity = useSharedValue(1);

  React.useEffect(() => {
    if (!visible) {
      cancelAnimation(dotOpacity);
      dotOpacity.value = 1;
      return;
    }
    if (reduceMotion) {
      dotOpacity.value = 1;
      return;
    }
    dotOpacity.value = withRepeat(
      withTiming(0.3, { duration: 700, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [visible, reduceMotion, dotOpacity]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: dotOpacity.value,
  }));

  if (!visible) return null;

  const elapsedLabel = formatElapsed(elapsedMs);
  const a11yLabel =
    state === 'stopping'
      ? `Recording stopping. ${elapsedLabel} elapsed.`
      : `Recording. ${elapsedLabel} elapsed.`;

  return (
    <View
      style={styles.container}
      accessibilityRole="text"
      accessibilityLabel={a11yLabel}
      accessibilityLiveRegion="polite"
    >
      <Animated.View style={[styles.dot, dotStyle]} />
      <Text style={styles.label}>REC</Text>
      <Text style={styles.timer}>{elapsedLabel}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 56,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.overlay,
    borderRadius: BORDER_RADIUS.full,
    gap: SPACING.xs + 2,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: REC_RED,
  },
  label: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  timer: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    letterSpacing: 0.4,
  },
});
