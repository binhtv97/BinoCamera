// ─── zoom-level-pill ────────────────────────────────────────────────────────
// v2.0 polish — small floating pill showing the current pinch-zoom level
// (e.g. `1.5×`, `5.0×`). Driven by the SharedValue the gesture hook writes
// into; subscribes via useAnimatedReaction so it never re-renders on JS
// thread during pinch (only when the rounded value changes).
//
// Visibility:
//   • Fades in on any zoom change.
//   • At 1.0× (within ±0.05): fades out after 1500ms.
//   • At any other zoom: stays visible.
//
// Anchored bottom-right, just above the preset strip + safe-area.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';

const FADE_DURATION_MS = 200;
const HIDE_AFTER_MS = 1500;
const NEUTRAL_TOLERANCE = 0.05;

interface Props {
  zoom: SharedValue<number>;
}

export function ZoomLevelPill({ zoom }: Props): React.ReactElement {
  const opacity = useSharedValue(0);
  const [displayValue, setDisplayValue] = React.useState(1);
  const hideTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateLabel = React.useCallback((next: number) => {
    setDisplayValue(next);
    opacity.value = withTiming(1, { duration: FADE_DURATION_MS });
    if (hideTimerRef.current != null) clearTimeout(hideTimerRef.current);
    if (Math.abs(next - 1) <= NEUTRAL_TOLERANCE) {
      hideTimerRef.current = setTimeout(() => {
        opacity.value = withTiming(0, { duration: FADE_DURATION_MS });
      }, HIDE_AFTER_MS);
    }
  }, [opacity]);

  useAnimatedReaction(
    () => zoom.value,
    (v, prev) => {
      'worklet';
      if (prev == null) return;
      const a = Math.round(v * 10) / 10;
      const b = Math.round(prev * 10) / 10;
      if (a === b) return;
      runOnJS(updateLabel)(a);
    },
    [updateLabel],
  );

  React.useEffect(() => () => {
    if (hideTimerRef.current != null) clearTimeout(hideTimerRef.current);
  }, []);

  const aStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <View style={styles.wrap} pointerEvents="none">
      <Animated.View style={[styles.pill, aStyle]}>
        <Text
          style={styles.label}
          accessibilityRole="text"
          accessibilityLabel={`Zoom ${displayValue.toFixed(1)} times`}
        >
          {displayValue.toFixed(1)}×
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: SPACING.xxl + 110 + 24,
    right: SPACING.md,
  },
  pill: {
    backgroundColor: COLORS.overlay,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: BORDER_RADIUS.full,
    minWidth: 48,
    alignItems: 'center',
  },
  label: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
});
