// ─── hue-slider ────────────────────────────────────────────────────────────
// Horizontal hue slider (0..360°). Track is a Skia LinearGradient through the
// full RGB hue wheel. Reused by split-tone + (future) HSL panels.

import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Canvas,
  LinearGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS, TIMING } from '../../constants/theme';
import {
  HIT_HEIGHT,
  THUMB_SIZE,
  THROTTLE_MS,
} from './adjustment-slider-styles';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

const HUE_GRADIENT = [
  '#FF0000', '#FFFF00', '#00FF00', '#00FFFF',
  '#0000FF', '#FF00FF', '#FF0000',
];

interface Props {
  value: number; // 0..360
  onLive: (v: number) => void;
  onCommit: (v: number) => void;
  label?: string;
}

export function HueSlider({
  value, onLive, onCommit, label = 'Hue',
}: Props): React.ReactElement {
  const reduceMotion = useReduceMotion();
  const trackWidth = useSharedValue(0);
  const dragValue = useSharedValue(value);
  const thumbScale = useSharedValue(1);
  const lastEmitJs = useRef(0);

  useEffect(() => {
    dragValue.value = value;
  }, [value, dragValue]);

  const emitChange = useCallback(
    (v: number) => {
      const now = Date.now();
      if (now - lastEmitJs.current < THROTTLE_MS) return;
      lastEmitJs.current = now;
      onLive(v);
    },
    [onLive],
  );
  const emitCommit = useCallback(
    (v: number) => {
      lastEmitJs.current = 0;
      onCommit(v);
    },
    [onCommit],
  );

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      'worklet';
      if (!reduceMotion) {
        thumbScale.value = withTiming(1.15, { duration: TIMING.fast });
      }
    })
    .onUpdate((e) => {
      'worklet';
      if (trackWidth.value <= 0) return;
      const ratio = Math.max(0, Math.min(1, e.x / trackWidth.value));
      const next = ratio * 360;
      dragValue.value = next;
      runOnJS(emitChange)(next);
    })
    .onEnd(() => {
      'worklet';
      thumbScale.value = withTiming(1, { duration: TIMING.fast });
      runOnJS(emitCommit)(dragValue.value);
    });

  const thumbStyle = useAnimatedStyle(() => {
    const w = trackWidth.value;
    if (w <= 0) {
      return { transform: [{ translateX: 0 }, { scale: thumbScale.value }] };
    }
    const ratio = dragValue.value / 360;
    const x = ratio * w - THUMB_SIZE / 2;
    return { transform: [{ translateX: x }, { scale: thumbScale.value }] };
  });

  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <GestureDetector gesture={pan}>
        <View
          style={styles.hit}
          onLayout={(e) => {
            trackWidth.value = e.nativeEvent.layout.width;
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: 360, now: Math.round(value) }}
        >
          <Canvas style={styles.canvas}>
            <Rect x={0} y={0} width={500} height={6}>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(500, 0)}
                colors={HUE_GRADIENT}
              />
            </Rect>
          </Canvas>
          <Animated.View style={[styles.thumb, thumbStyle]} />
        </View>
      </GestureDetector>
      <Text style={styles.value}>{Math.round(value)}°</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: HIT_HEIGHT,
    gap: SPACING.sm,
  },
  label: { width: 36, color: COLORS.textPrimary, fontSize: 12 },
  hit: {
    flex: 1,
    height: HIT_HEIGHT,
    justifyContent: 'center',
    overflow: 'visible',
  },
  canvas: { width: '100%', height: 6, borderRadius: 3, overflow: 'hidden' },
  thumb: {
    position: 'absolute',
    top: HIT_HEIGHT / 2 - THUMB_SIZE / 2,
    left: 0,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.accent,
    borderWidth: 2,
    borderColor: COLORS.background,
  },
  value: {
    width: 40,
    textAlign: 'right',
    color: COLORS.textSecondary,
    fontSize: 11,
    fontVariant: ['tabular-nums'] as const,
  },
});
