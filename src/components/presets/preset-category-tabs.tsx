// ─── preset-category-tabs ──────────────────────────────────────────────────
// Horizontal scrollable tab bar that filters the preset strip by
// PresetCategory. Composes AND with the favoritesOnly setting — e.g. tab
// "Cinema" with favoritesOnly=true shows cinema presets that are also
// favourited.
//
// Rendered in two places:
//   • Camera viewfinder, above PresetStrip (overlay over the live preview)
//   • Editor screen, above EditorPresetList
//
// State source: useSettings().activeCategory + setActiveCategory — persisted
// across launches so the user's preferred filter sticks.

import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
} from 'react-native';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import {
  useSettings,
  type PresetCategoryFilter,
} from '../../hooks/use-settings';
import { selection as hapticSelection } from '../../services/haptics';

interface TabDef {
  value: PresetCategoryFilter;
  label: string;
}

const TABS: ReadonlyArray<TabDef> = [
  { value: 'all',     label: 'All'      },
  { value: 'classic', label: 'Classic'  },
  { value: 'bw',      label: 'B&W'      },
  { value: 'cinema',  label: 'Cinema'   },
  { value: 'vintage', label: 'Vintage'  },
  { value: 'pro',     label: 'Pro'      },
];

interface Props {
  /** Override host theme — camera overlay is dark, editor matches surface. */
  variant?: 'overlay' | 'surface';
}

export const PresetCategoryTabs = React.memo(function PresetCategoryTabs({
  variant = 'surface',
}: Props): React.ReactElement {
  const { activeCategory, setActiveCategory } = useSettings();

  const handleSelect = React.useCallback(
    (v: PresetCategoryFilter) => {
      if (v === activeCategory) return;
      hapticSelection();
      setActiveCategory(v);
    },
    [activeCategory, setActiveCategory],
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.scroll, variant === 'overlay' && styles.scrollOverlay]}
      contentContainerStyle={styles.content}
      accessibilityLabel="Preset category filter"
    >
      {TABS.map((tab) => {
        const isActive = tab.value === activeCategory;
        return (
          <TouchableOpacity
            key={tab.value}
            onPress={() => handleSelect(tab.value)}
            style={[
              styles.tab,
              isActive && styles.tabActive,
              variant === 'overlay' && styles.tabOverlay,
              isActive && variant === 'overlay' && styles.tabActiveOverlay,
            ]}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`${tab.label} preset filter`}
            accessibilityState={{ selected: isActive }}
          >
            <Text
              style={[
                styles.label,
                isActive && styles.labelActive,
                variant === 'overlay' && styles.labelOverlay,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
});

/**
 * Pure filter helper — exposed so call sites can compose
 * `applyCategoryFilter(applyFavoritesFilter(presets, ...), category)` in
 * either order; both are independent narrowings.
 */
export function applyCategoryFilter<P extends { category: string }>(
  presets: P[],
  category: PresetCategoryFilter,
): P[] {
  if (category === 'all') return presets;
  return presets.filter((p) => p.category === category);
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    backgroundColor: COLORS.background,
  },
  scrollOverlay: {
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    gap: SPACING.xs,
    alignItems: 'center',
  },
  tab: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: COLORS.surface,
  },
  tabOverlay: {
    backgroundColor: 'rgba(20,20,20,0.55)',
  },
  tabActive: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.accent,
  },
  tabActiveOverlay: {
    backgroundColor: 'rgba(201,169,110,0.18)',
    borderColor: COLORS.accent,
  },
  label: {
    color: COLORS.textMuted,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  labelOverlay: {
    color: COLORS.textPrimary,
  },
  labelActive: {
    color: COLORS.accent,
  },
});
