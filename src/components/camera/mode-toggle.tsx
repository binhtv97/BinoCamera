// ─── mode-toggle ─────────────────────────────────────────────────────────────
// v2.1 — explicit two-segment pill (PHOTO / VIDEO) anchored just above the
// shutter, below the preset strip. Tap a segment to switch capture modes.
// No drag/swipe — clean, discoverable UI per spec.
//
// Disabled while recording (can't switch mid-record).

import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { COLORS, BORDER_RADIUS, SPACING } from '../../constants/theme';
import type { CaptureMode } from '../../hooks/use-camera-controls';

interface Props {
  mode: CaptureMode;
  onChange: (mode: CaptureMode) => void;
  /** Disabled during recording so the user can't swap mid-record. */
  disabled?: boolean;
}

const SEGMENTS: ReadonlyArray<{ id: CaptureMode; label: string }> = [
  { id: 'photo', label: 'PHOTO' },
  { id: 'video', label: 'VIDEO' },
];

export function ModeToggle({
  mode,
  onChange,
  disabled = false,
}: Props): React.ReactElement {
  const handlePress = (next: CaptureMode) => {
    if (disabled || next === mode) return;
    Haptics.selectionAsync().catch(() => {});
    onChange(next);
  };

  return (
    <View
      style={[styles.container, disabled && styles.disabled]}
      pointerEvents={disabled ? 'none' : 'auto'}
      accessibilityRole="tablist"
    >
      {SEGMENTS.map((seg) => {
        const active = seg.id === mode;
        return (
          <Pressable
            key={seg.id}
            onPress={() => handlePress(seg.id)}
            style={[styles.segment, active && styles.segmentActive]}
            accessibilityRole="tab"
            accessibilityLabel={`${seg.label} mode`}
            accessibilityHint={
              active
                ? `${seg.label} mode is selected`
                : `Switches to ${seg.label} mode`
            }
            accessibilityState={{ selected: active, disabled }}
          >
            <Text
              style={[styles.label, active ? styles.labelActive : styles.labelInactive]}
            >
              {seg.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 124, // sits above the 72pt shutter (anchored at bottom: 32)
    alignSelf: 'center',
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 2,
  },
  disabled: {
    opacity: 0.4,
  },
  segment: {
    paddingVertical: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.full,
    minWidth: 76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: COLORS.accent,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  labelActive: {
    color: COLORS.background,
  },
  labelInactive: {
    color: COLORS.textSecondary,
  },
});
