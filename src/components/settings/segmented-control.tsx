// ─── segmented-control ───────────────────────────────────────────────────────
// Lightweight iOS-style segmented control. v1.1 Settings uses it for the
// JPEG quality stepper (5 numeric segments) and the EXIF mode binary picker.
// No native dep — rendered as a row of TouchableOpacity buttons.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, BORDER_RADIUS, SPACING } from '../../constants/theme';

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
}

interface Props<T extends string | number> {
  value: T;
  options: SegmentOption<T>[];
  onChange: (next: T) => void;
  accessibilityLabel?: string;
}

export function SegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
  accessibilityLabel,
}: Props<T>): React.ReactElement {
  return (
    <View
      style={styles.wrap}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <TouchableOpacity
            key={String(opt.value)}
            style={[styles.btn, active && styles.btnActive]}
            onPress={() => onChange(opt.value)}
            accessibilityRole="tab"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: active }}
            accessibilityHint="Double tap to choose this option"
          >
            <Text style={[styles.label, active && styles.labelActive]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.sm,
    padding: 2,
    gap: 2,
  },
  btn: {
    paddingVertical: SPACING.xs + 2,
    paddingHorizontal: SPACING.sm,
    borderRadius: BORDER_RADIUS.sm,
    minWidth: 44,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnActive: {
    backgroundColor: COLORS.surfaceElevated,
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  labelActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
});
