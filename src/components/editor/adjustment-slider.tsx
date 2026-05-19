// ─── adjustment-slider ──────────────────────────────────────────────────────
// Single horizontal slider row. Layout: 70pt label + flex track + 50pt value.
// Gesture.Pan + Reanimated SharedValue for 60fps drag. JS-side updates
// throttled to ~10/s for smooth live preview. Commits final value on end.
// Double-tap → reset to default. accessibilityRole="adjustable" with
// VoiceOver swipe-up/down increments of (max-min)/20.

import React, { useCallback, useEffect, useRef } from 'react';
import {
  Text,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  runOnJS,
  withTiming,
} from 'react-native-reanimated';
import { TIMING } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';
import { tapLight } from '../../services/haptics';
import {
  sliderStyles,
  THUMB_SIZE,
  THROTTLE_MS,
} from './adjustment-slider-styles';

interface Props {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  onValueChange: (v: number) => void; // throttled live update during drag
  onValueCommit: (v: number) => void; // final value on gesture end
}

function formatValue(v: number, isBipolar: boolean): string {
  if (isBipolar) {
    const sign = v > 0 ? '+' : v < 0 ? '−' : '';
    return `${sign}${Math.abs(v).toFixed(2)}`;
  }
  return v.toFixed(2);
}

export function AdjustmentSlider({
  label,
  value,
  defaultValue,
  min,
  max,
  onValueChange,
  onValueCommit,
}: Props): React.ReactElement {
  const reduceMotion = useReduceMotion();
  const trackWidth = useSharedValue(0);
  const dragValue = useSharedValue(value);
  const thumbScale = useSharedValue(1);
  const thumbFlash = useSharedValue(1);
  const lastEmitJs = useRef(0);

  // Sync shared value when prop changes externally (e.g. preset applied, undo).
  useEffect(() => {
    dragValue.value = value;
  }, [value, dragValue]);

  const isBipolar = min < 0;
  const range = max - min;

  const emitChange = useCallback(
    (v: number) => {
      const now = Date.now();
      if (now - lastEmitJs.current < THROTTLE_MS) return;
      lastEmitJs.current = now;
      onValueChange(v);
    },
    [onValueChange],
  );

  const emitCommit = useCallback(
    (v: number) => {
      lastEmitJs.current = 0;
      onValueCommit(v);
    },
    [onValueCommit],
  );

  const resetToDefault = useCallback(() => {
    tapLight();
    dragValue.value = defaultValue;
    onValueCommit(defaultValue);
  }, [defaultValue, dragValue, onValueCommit]);

  const panGesture = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      'worklet';
      if (reduceMotion) {
        thumbFlash.value = withTiming(0.5, { duration: TIMING.fast });
      } else {
        thumbScale.value = withTiming(1.15, { duration: TIMING.fast });
      }
    })
    .onUpdate((e) => {
      'worklet';
      if (trackWidth.value <= 0) return;
      const ratio = Math.max(0, Math.min(1, e.x / trackWidth.value));
      const next = min + ratio * range;
      dragValue.value = next;
      runOnJS(emitChange)(next);
    })
    .onEnd(() => {
      'worklet';
      if (reduceMotion) {
        thumbFlash.value = withTiming(1, { duration: TIMING.fast });
      } else {
        thumbScale.value = withTiming(1, { duration: TIMING.fast });
      }
      runOnJS(emitCommit)(dragValue.value);
    })
    .onFinalize(() => {
      'worklet';
      thumbScale.value = withTiming(1, { duration: TIMING.fast });
      thumbFlash.value = withTiming(1, { duration: TIMING.fast });
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(280)
    .onEnd(() => {
      'worklet';
      runOnJS(resetToDefault)();
    });

  const composedGesture = Gesture.Race(doubleTapGesture, panGesture);

  const thumbStyle = useAnimatedStyle(() => {
    const w = trackWidth.value;
    if (w <= 0) {
      return {
        transform: [{ translateX: 0 }, { scale: thumbScale.value }],
        opacity: thumbFlash.value,
      };
    }
    const ratio = (dragValue.value - min) / range;
    const x = ratio * w - THUMB_SIZE / 2;
    return {
      transform: [{ translateX: x }, { scale: thumbScale.value }],
      opacity: thumbFlash.value,
    };
  });

  const tickPercent = isBipolar
    ? ((0 - min) / range) * 100
    : ((defaultValue - min) / range) * 100;

  const a11yStep = range / 20;

  const handleA11yAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment') {
      onValueCommit(Math.min(max, value + a11yStep));
    } else if (e.nativeEvent.actionName === 'decrement') {
      onValueCommit(Math.max(min, value - a11yStep));
    }
  };

  return (
    <View style={sliderStyles.row} accessible={false}>
      <Text style={sliderStyles.label} numberOfLines={1}>
        {label}
      </Text>
      <GestureDetector gesture={composedGesture}>
        <View
          style={sliderStyles.hitArea}
          onLayout={(e) => {
            trackWidth.value = e.nativeEvent.layout.width;
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max, now: value }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={handleA11yAction}
        >
          <View style={sliderStyles.track} />
          <View style={[sliderStyles.tick, { left: `${tickPercent}%` }]} />
          <Animated.View style={[sliderStyles.thumb, thumbStyle]} />
        </View>
      </GestureDetector>
      <Text style={sliderStyles.value} numberOfLines={1}>
        {formatValue(value, isBipolar)}
      </Text>
    </View>
  );
}
