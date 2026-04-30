// ─── editor-toast ────────────────────────────────────────────────────────────
// Lightweight toast for editor success messages (e.g. "Saved as <name>").
// Bump `messageKey` (parent monotonic counter) to retrigger; pass `text` for
// content. Auto-dismisses after 2s. Reduce Motion drops the slide-in.

import React from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

const VISIBLE_MS = 2000;
const FADE_MS = 180;
const SLIDE_DISTANCE = -12;

interface Props {
  messageKey: number; // bump to show new toast
  text: string | null;
  onDismiss: () => void;
}

export function EditorToast({
  messageKey,
  text,
  onDismiss,
}: Props): React.ReactElement | null {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(SLIDE_DISTANCE);
  const reduceMotion = useReduceMotion();

  React.useEffect(() => {
    if (!text || messageKey === 0) {
      opacity.value = withTiming(0, { duration: FADE_MS });
      return;
    }
    if (reduceMotion) {
      translateY.value = 0;
    } else {
      translateY.value = withTiming(0, { duration: FADE_MS });
    }
    opacity.value = withTiming(1, { duration: FADE_MS });
    AccessibilityInfo.announceForAccessibility(text);

    const t = setTimeout(() => {
      opacity.value = withTiming(0, { duration: FADE_MS });
      if (!reduceMotion) {
        translateY.value = withTiming(SLIDE_DISTANCE, { duration: FADE_MS });
      }
      onDismiss();
    }, VISIBLE_MS);
    return () => clearTimeout(t);
  }, [messageKey, text, reduceMotion, onDismiss, opacity, translateY]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (!text) return null;

  return (
    <Animated.View style={[styles.toast, style]} pointerEvents="none">
      <Text style={styles.text} numberOfLines={1}>
        {text}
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
