// ─── slider-group ────────────────────────────────────────────────────────────
// Collapsible header + body wrapper for a group of sliders (Tone / Color /
// Effects). Default expanded. Tap header to toggle. Reduce Motion uses
// opacity flash instead of chevron rotation.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, TIMING } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

interface Props {
  title: string;
  children: React.ReactNode;
  defaultExpanded?: boolean;
}

export function SliderGroup({
  title,
  children,
  defaultExpanded = true,
}: Props): React.ReactElement {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const reduceMotion = useReduceMotion();
  const rotate = useSharedValue(defaultExpanded ? 90 : 0);
  const flash = useSharedValue(1);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (reduceMotion) {
      flash.value = withTiming(0.4, { duration: TIMING.fast }, () => {
        flash.value = withTiming(1, { duration: TIMING.fast });
      });
    } else {
      rotate.value = withTiming(next ? 90 : 0, { duration: TIMING.fast });
    }
  };

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotate.value}deg` }],
    opacity: flash.value,
  }));

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={styles.header}
        onPress={handleToggle}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${title} group`}
        accessibilityState={{ expanded }}
        accessibilityHint="Double tap to collapse or expand"
      >
        <Text style={styles.title}>{title}</Text>
        <Animated.Text style={[styles.chevron, chevronStyle]}>›</Animated.Text>
      </TouchableOpacity>
      {expanded && <View style={styles.body}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingVertical: SPACING.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.xs,
  },
  title: {
    color: COLORS.textSecondary,
    fontSize: 11,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  chevron: {
    color: COLORS.textMuted,
    fontSize: 18,
    lineHeight: 18,
    width: 18,
    textAlign: 'center',
  },
  body: {
    paddingTop: SPACING.xs,
    gap: SPACING.sm,
  },
});
