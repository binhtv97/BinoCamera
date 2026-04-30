// ─── preset-strip ───────────────────────────────────────────────────────────
// Horizontal preset selector. v1.1: data source flipped from FILM_PRESETS
// constant to a `presets` prop (merged builtins + customs) so favorites and
// future custom presets just plug in. Heart toggle + custom-delete handled in
// PresetCell; this strip just forwards.
//
// FlatList (NOT FlashList; @FE spike §7 ruled FlashList unnecessary at <=12
// cells). snapToInterval = cellWidth so cells snap to centre. getItemLayout
// supplied for jank-free snap on cold scroll.

import React from 'react';
import {
  Dimensions,
  FlatList,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { COLORS, SPACING } from '../../constants/theme';
import type { FilmPreset } from '../../types';
import { PresetCell } from './preset-cell';

// ─── Layout constants ────────────────────────────────────────────────────────

const SCREEN_W = Dimensions.get('window').width;
const THUMB_SIZE = 56;
const CELL_WIDTH = 76;
const SIDE_PADDING = (SCREEN_W - CELL_WIDTH) / 2;

interface Props {
  presets: FilmPreset[];
  selectedPreset: FilmPreset;
  onSelect: (preset: FilmPreset) => void;
  isFavorite: (presetId: string) => boolean;
  isCustom: (presetId: string) => boolean;
  onToggleFavorite: (presetId: string) => void;
  onDeleteCustom?: (presetId: string) => void;
}

export function PresetStrip({
  presets,
  selectedPreset,
  onSelect,
  isFavorite,
  isCustom,
  onToggleFavorite,
  onDeleteCustom,
}: Props): React.ReactElement {
  const listRef = React.useRef<FlatList<FilmPreset>>(null);
  const lastSnappedIndex = React.useRef<number>(
    presets.findIndex((p) => p.id === selectedPreset.id),
  );

  const initialIndex = React.useMemo(() => {
    const i = presets.findIndex((p) => p.id === selectedPreset.id);
    return i < 0 ? 0 : i;
  }, [presets, selectedPreset.id]);

  const getItemLayout = React.useCallback(
    (_: ArrayLike<FilmPreset> | null | undefined, index: number) => ({
      length: CELL_WIDTH,
      offset: CELL_WIDTH * index,
      index,
    }),
    [],
  );

  const handleMomentumEnd = React.useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const index = Math.round(x / CELL_WIDTH);
      const clamped = Math.max(0, Math.min(index, presets.length - 1));
      if (clamped === lastSnappedIndex.current) return;
      lastSnappedIndex.current = clamped;
      const next = presets[clamped];
      if (next != null && next.id !== selectedPreset.id) {
        onSelect(next);
      }
    },
    [onSelect, presets, selectedPreset.id],
  );

  const renderItem: ListRenderItem<FilmPreset> = React.useCallback(
    ({ item, index }) => {
      const isActive = item.id === selectedPreset.id;
      const custom = isCustom(item.id);
      return (
        <PresetCell
          preset={item}
          isActive={isActive}
          isFavorite={isFavorite(item.id)}
          isCustom={custom}
          cellWidth={CELL_WIDTH}
          thumbSize={THUMB_SIZE}
          onPress={() => {
            if (isActive) return;
            lastSnappedIndex.current = index;
            listRef.current?.scrollToIndex({ index, animated: true });
            onSelect(item);
          }}
          onToggleFavorite={() => onToggleFavorite(item.id)}
          onDeleteCustom={
            custom && onDeleteCustom != null
              ? () => onDeleteCustom(item.id)
              : undefined
          }
        />
      );
    },
    [
      onSelect,
      onToggleFavorite,
      onDeleteCustom,
      isFavorite,
      isCustom,
      selectedPreset.id,
    ],
  );

  // Empty-state copy when favorites-only filter yields no presets.
  if (presets.length === 0) {
    return (
      <View style={styles.wrap} pointerEvents="box-none">
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyText}>
            No favorites yet. Tap the heart on a preset to add it here.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <FlatList
        ref={listRef}
        data={presets}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CELL_WIDTH}
        decelerationRate="fast"
        getItemLayout={getItemLayout}
        initialScrollIndex={initialIndex}
        contentContainerStyle={styles.content}
        onMomentumScrollEnd={handleMomentumEnd}
        accessibilityLabel="Film preset selector"
        accessibilityHint="Swipe left or right to choose a preset"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 124,
    height: 110,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: SIDE_PADDING,
    alignItems: 'flex-start',
    paddingTop: 8,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
  },
  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 18,
  },
});

export const PRESET_STRIP_CELL_WIDTH = CELL_WIDTH;
export const PRESET_STRIP_THUMB_SIZE = THUMB_SIZE;
