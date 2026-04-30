// ─── ae-af-lock-pill ───────────────────────────────────────────────────────
// P4 / T2.2 — "AE/AF Locked" pill. Visible while controls.aeAfLocked is
// true. Anchored 32pt below status bar (i.e. SPACING.xxl + 32 from top)
// per UX State 5b spec.
//
// Accent background, dark text (#0A0A0A) — high contrast since the
// background is COLORS.accent.

import React from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  visible: boolean;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function AeAfLockPill({
  visible,
}: Props): React.ReactElement | null {
  const opacity = useSharedValue(0);

  React.useEffect(() => {
    opacity.value = withTiming(visible ? 1 : 0, { duration: 200 });
    if (visible) {
      AccessibilityInfo.announceForAccessibility(
        'Auto exposure and auto focus locked',
      );
    }
  }, [visible, opacity]);

  const aStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (!visible) return null;

  return (
    <View style={styles.wrap} pointerEvents="none">
      <Animated.View style={[styles.pill, aStyle]}>
        <Text
          style={styles.label}
          accessibilityRole="text"
          accessibilityLabel="Auto exposure and auto focus locked"
        >
          AE/AF LOCKED
        </Text>
      </Animated.View>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: SPACING.xxl + 56 + 8,    // below top bar
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pill: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: BORDER_RADIUS.full,
  },
  label: {
    color: '#0A0A0A',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
});
