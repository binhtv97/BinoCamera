// ─── instant-save-toast ──────────────────────────────────────────────────────
// v1.1 — when postCaptureReview === 'instant' the camera-screen suppresses
// the post-capture modal and shows this brief Saved toast instead. Anchored
// just below the top bar; auto-dismiss 1.5s; Reduce Motion uses opacity-only.
//
// `imageUri` change drives one show cycle. The parent owns the dismissal by
// flipping `imageUri` back to null (or by ignoring re-fires while visible —
// we re-trigger on every key change so rapid captures still get visible
// confirmation).

import React from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

const VISIBLE_MS = 1500;
const FADE_MS = 180;
const SLIDE_DISTANCE = -16;

interface Props {
  /** Bumped key — every new value triggers one show cycle. null = hidden. */
  imageUri: string | null;
  presetName: string;
  onDismiss: () => void;
}

export function InstantSaveToast({
  imageUri,
  presetName,
  onDismiss,
}: Props): React.ReactElement | null {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(SLIDE_DISTANCE);
  const reduceMotion = useReduceMotion();

  React.useEffect(() => {
    if (imageUri == null) {
      opacity.value = withTiming(0, { duration: FADE_MS });
      if (!reduceMotion) {
        translateY.value = withTiming(SLIDE_DISTANCE, { duration: FADE_MS });
      }
      return undefined;
    }
    if (reduceMotion) translateY.value = 0;
    else translateY.value = withTiming(0, { duration: FADE_MS });
    opacity.value = withTiming(1, { duration: FADE_MS });
    AccessibilityInfo.announceForAccessibility(`Saved with ${presetName}`);

    const t = setTimeout(onDismiss, VISIBLE_MS);
    return () => clearTimeout(t);
  }, [imageUri, presetName, reduceMotion, onDismiss, opacity, translateY]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (imageUri == null) return null;

  return (
    <Animated.View style={[styles.toast, style]} pointerEvents="none">
      <Text style={styles.text} numberOfLines={1}>
        Saved · {presetName}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    top: 96,
    alignSelf: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  text: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
});
