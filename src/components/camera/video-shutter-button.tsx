// ─── video-shutter-button ───────────────────────────────────────────────────
// v2.1 — record button (red ring + red square inner). Forked from
// shutter-button to keep each file focused per spec budget.
//
// Idle:      72pt red outer ring + 24pt rounded red square inner.
// Recording: 72pt red outer ring + 16pt rounded STOP square + subtle pulse
//            (Reduce Motion: opacity blink).

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

const OUTER_SIZE = 72;
const IDLE_INNER = 24;
const REC_INNER = 16;
const REC_RED = '#FF453A';

interface Props {
  onPress: () => void;
  isRecording: boolean;
  /** Disable while transitioning into 'saving' (post-stop) so user can't tap. */
  disabled: boolean;
}

export function VideoShutterButton({
  onPress,
  isRecording,
  disabled,
}: Props): React.ReactElement {
  const pulseOpacity = useSharedValue(1);
  const reduceMotion = useReduceMotion();

  React.useEffect(() => {
    if (!isRecording) {
      cancelAnimation(pulseOpacity);
      pulseOpacity.value = 1;
      return;
    }
    pulseOpacity.value = withRepeat(
      withTiming(reduceMotion ? 0.5 : 0.55, {
        duration: reduceMotion ? 600 : 700,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true,
    );
    return () => {
      cancelAnimation(pulseOpacity);
    };
  }, [isRecording, reduceMotion, pulseOpacity]);

  const innerStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }));

  const handlePressIn = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  };

  return (
    <View style={styles.wrap} pointerEvents={disabled ? 'none' : 'box-none'}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        disabled={disabled}
        style={[styles.outer, disabled && styles.disabled]}
        accessibilityRole="button"
        accessibilityLabel={isRecording ? 'Stop recording' : 'Start recording'}
        accessibilityState={{ disabled, busy: isRecording }}
      >
        <Animated.View
          style={[
            styles.inner,
            {
              width: isRecording ? REC_INNER : IDLE_INNER,
              height: isRecording ? REC_INNER : IDLE_INNER,
              borderRadius: isRecording ? 4 : 6,
            },
            innerStyle,
          ]}
        />
      </Pressable>
    </View>
  );
}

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
    borderColor: REC_RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    backgroundColor: REC_RED,
  },
  disabled: {
    opacity: 0.5,
  },
});
