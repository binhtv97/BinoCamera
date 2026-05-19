// ─── recording-indicator ─────────────────────────────────────────────────────
// v2.4 — top-center pill with three visual states:
//   'recording'  — red dot (pulsing) + "REC" + MM:SS elapsed
//   'stopping'   — same as recording but with "stopping" voice-over phrasing
//   'processing' — small spinning ring + "PROCESSING <pct>%"
//
// Reduce Motion compliance:
//   - 'recording'/'stopping': solid dot (no opacity pulse)
//   - 'processing': opacity-only pulse, no rotation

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

export type RecordingPillState = 'recording' | 'stopping' | 'processing';

interface Props {
  visible: boolean;
  state: RecordingPillState;
  elapsedMs: number;
  /** Post-process progress in [0,1]. Only used when state==='processing'. */
  progress?: number;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function clampPct(p: number | undefined): number {
  if (p == null || !Number.isFinite(p)) return 0;
  return Math.max(0, Math.min(100, Math.round(p * 100)));
}

// Memoised — CameraScreen / CameraViewfinder pass through props that change
// less frequently than the parent re-renders (now that the recorder timer is
// 1Hz aligned, elapsedMs changes once per second; the recordingState changes
// only at lifecycle transitions). Without memo, every parent reconcile —
// including every preset switch, zoom, focus tap — caused this component to
// reconcile its Reanimated subtree which is wasted work.
export const RecordingIndicator = React.memo(function RecordingIndicator({
  visible,
  state,
  elapsedMs,
  progress,
}: Props): React.ReactElement | null {
  const reduceMotion = useReduceMotion();
  const dotOpacity = useSharedValue(1);
  const spinDeg = useSharedValue(0);

  const isProcessing = state === 'processing';

  React.useEffect(() => {
    if (!visible) {
      cancelAnimation(dotOpacity);
      cancelAnimation(spinDeg);
      dotOpacity.value = 1;
      spinDeg.value = 0;
      return;
    }
    if (isProcessing) {
      cancelAnimation(dotOpacity);
      dotOpacity.value = 1;
      if (reduceMotion) {
        spinDeg.value = 0;
        dotOpacity.value = withRepeat(
          withTiming(0.4, { duration: 700, easing: Easing.inOut(Easing.ease) }),
          -1,
          true,
        );
      } else {
        spinDeg.value = withRepeat(
          withTiming(360, { duration: 900, easing: Easing.linear }),
          -1,
          false,
        );
      }
      return;
    }
    cancelAnimation(spinDeg);
    spinDeg.value = 0;
    if (reduceMotion) {
      dotOpacity.value = 1;
      return;
    }
    dotOpacity.value = withRepeat(
      withTiming(0.3, { duration: 700, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [visible, isProcessing, reduceMotion, dotOpacity, spinDeg]);

  const dotStyle = useAnimatedStyle(() => ({ opacity: dotOpacity.value }));
  const spinStyle = useAnimatedStyle(() => ({
    opacity: dotOpacity.value,
    transform: [{ rotate: `${spinDeg.value}deg` }],
  }));

  if (!visible) return null;

  if (isProcessing) {
    const pct = clampPct(progress);
    const a11yLabel = `Processing video. ${pct} percent complete.`;
    return (
      <View
        style={styles.container}
        accessibilityRole="text"
        accessibilityLabel={a11yLabel}
        accessibilityLiveRegion="polite"
      >
        <Animated.View style={[styles.spinner, spinStyle]} />
        <Text style={styles.label}>PROCESSING</Text>
        <Text style={styles.timer}>{pct}%</Text>
      </View>
    );
  }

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
});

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
  spinner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: REC_RED,
    borderTopColor: 'transparent',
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
