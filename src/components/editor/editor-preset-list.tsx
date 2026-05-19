// ─── editor-preset-list ─────────────────────────────────────────────────────
// Horizontal preset strip rendered above the slider panel.
// Pure presentation — host owns active state + tap handler.

import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FilmPreset } from '../../types';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';

interface Props {
  presets: FilmPreset[];
  activePresetId: string | null;
  onSelect: (preset: FilmPreset) => void;
}

// Memoised — the editor host re-renders ~10× per second during slider drags
// (liveAdjustments ticks). Without memo, all 28 preset cells reconcile on
// every tick even though the preset list and active id never change mid-
// drag. Props are simple (array ref + string + callback), so shallow equality
// is exactly the right check.
export const EditorPresetList = React.memo(function EditorPresetList({
  presets,
  activePresetId,
  onSelect,
}: Props): React.ReactElement {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.strip}
      contentContainerStyle={styles.content}
    >
      {presets.map((preset) => {
        const isActive = activePresetId === preset.id;
        return (
          <TouchableOpacity
            key={preset.id}
            style={styles.item}
            onPress={() => onSelect(preset)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`${preset.name} preset`}
            accessibilityState={{ selected: isActive }}
          >
            <View
              style={[
                styles.swatch,
                { backgroundColor: preset.thumbnail },
                isActive && styles.swatchActive,
              ]}
            />
            <Text style={[styles.name, isActive && styles.nameActive]} numberOfLines={1}>
              {preset.name}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  strip: {
    flexGrow: 0,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  content: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.md,
    alignItems: 'center',
  },
  item: {
    alignItems: 'center',
    gap: 5,
  },
  swatch: {
    width: 52,
    height: 52,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchActive: {
    borderColor: COLORS.accent,
    transform: [{ scale: 1.1 }],
  },
  name: {
    color: COLORS.textMuted,
    fontSize: 9,
    letterSpacing: 0.5,
    textAlign: 'center',
    maxWidth: 60,
  },
  nameActive: {
    color: COLORS.accent,
  },
});
