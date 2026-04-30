// ─── shutter-button ─────────────────────────────────────────────────────────
// P4 polished shutter — replaces P3 debug button.
//
// Spec (UX wireframes State 3):
//   • 72pt outer ring (4pt stroke, white)
//   • 60pt inner solid white circle
//   • On press-down: inner shrinks to 52pt, 100ms spring (or opacity-only
//     under Reduce Motion)
//   • Disabled (opacity 0.5) when isCapturing true
//   • Anchored bottom-centre, 32pt above safe-area-bottom
//
// Haptics: Medium impact on press-down.
//
// v2.1 — accepts optional `mode`/`isRecording` props; when mode === 'video'
// the parent should render <VideoShutterButton/> instead. The viewfinder
// dispatches based on captureMode so this file stays photo-only and small.

import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { COLORS } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

// ─── Constants ───────────────────────────────────────────────────────────────

const OUTER_SIZE = 72;
const INNER_SIZE = 60;
const INNER_PRESSED = 52;

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  onPress: () => void;
  isCapturing: boolean;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function ShutterButton({
  onPress,
  isCapturing,
}: Props): React.ReactElement {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const reduceMotion = useReduceMotion();

  const innerStyle = useAnimatedStyle(() => ({
    width: scale.value * INNER_SIZE,
    height: scale.value * INNER_SIZE,
    borderRadius: (scale.value * INNER_SIZE) / 2,
    opacity: opacity.value,
  }));

  const handlePressIn = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (reduceMotion) {
      // Opacity-only crossfade per UX motion table Reduce Motion override
      opacity.value = withTiming(0.6, { duration: 100 });
    } else {
      scale.value = withSpring(INNER_PRESSED / INNER_SIZE, {
        damping: 14,
        stiffness: 220,
      });
    }
  };

  const handlePressOut = () => {
    if (reduceMotion) {
      opacity.value = withTiming(1, { duration: 100 });
    } else {
      scale.value = withSpring(1, { damping: 14, stiffness: 220 });
    }
  };

  return (
    <View
      style={styles.wrap}
      pointerEvents={isCapturing ? 'none' : 'box-none'}
    >
      <Pressable
        style={[styles.outer, isCapturing && styles.disabled]}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={isCapturing}
        accessibilityRole="button"
        accessibilityLabel="Capture photo"
        accessibilityState={{ disabled: isCapturing }}
      >
        <Animated.View style={[styles.inner, innerStyle]} />
      </Pressable>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: 32,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outer: {
    width: OUTER_SIZE,
    height: OUTER_SIZE,
    borderRadius: OUTER_SIZE / 2,
    borderWidth: 4,
    borderColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  inner: {
    backgroundColor: COLORS.textPrimary,
  },
  disabled: {
    opacity: 0.5,
  },
});
