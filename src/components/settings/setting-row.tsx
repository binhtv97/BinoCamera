// ─── setting-row ─────────────────────────────────────────────────────────────
// Reusable row primitive for the Settings screen. Renders a left-anchored
// label + optional caption above a right-anchored control slot. Keeps the
// settings screen's JSX flat and readable.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING } from '../../constants/theme';

interface Props {
  label: string;
  caption?: string;
  children: React.ReactNode;
}

export function SettingRow({ label, caption, children }: Props): React.ReactElement {
  return (
    <View style={styles.row}>
      <View style={styles.head}>
        <View style={styles.labelWrap}>
          <Text style={styles.label}>{label}</Text>
          {caption != null && <Text style={styles.caption}>{caption}</Text>}
        </View>
        <View style={styles.control}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  labelWrap: {
    flex: 1,
  },
  label: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  caption: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  control: {
    flexShrink: 0,
  },
});
