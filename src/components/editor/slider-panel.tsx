// ─── slider-panel ────────────────────────────────────────────────────────────
// Bottom panel hosting all 10 color-grading sliders, organised into 3 groups:
//   • Tone   — Brightness, Contrast, Highlights, Shadows
//   • Color  — Saturation, Warmth (temperature), Tint
//   • Effects — Fade, Grain, Vignette
//
// Performance approach: THROTTLED LIVE STATE (NOT a SharedValue-fed Skia
// path). During a slider drag we emit `onLiveAdjust(adjustments)` ~10x/sec
// — host (EditorScreen) routes that into a local "live preview" state that
// SkiaImageRenderer consumes. History (`setAdjustment`) is committed only
// once per gesture (on `onValueCommit`). This keeps the history clean (one
// undoable step per slider drag) AND keeps the Skia preview at 60fps because
// memoised buildColorMatrix() runs on a coarsely throttled cadence.
//
// If smoothness ever regresses on iPhone 12 mini we can promote
// `liveAdjustments` into a SharedValue + useDerivedValue pipe, but the
// current approach is YAGNI-correct for v1.2.

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ImageAdjustments } from '../../types';
import { ADJUSTMENT_RANGES, DEFAULT_ADJUSTMENTS } from '../../constants/defaults';
import { COLORS, SPACING } from '../../constants/theme';
import { AdjustmentSlider } from './adjustment-slider';
import { SliderGroup } from './slider-group';

type Key = keyof ImageAdjustments;

interface SliderDef {
  key: Key;
  label: string;
}

const TONE: SliderDef[] = [
  { key: 'brightness', label: 'Brightness' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'highlights', label: 'Highlights' },
  { key: 'shadows', label: 'Shadows' },
];

const COLOR_GROUP: SliderDef[] = [
  { key: 'saturation', label: 'Saturation' },
  { key: 'temperature', label: 'Warmth' },
  { key: 'tint', label: 'Tint' },
];

const EFFECTS: SliderDef[] = [
  { key: 'fade', label: 'Fade' },
  { key: 'grain', label: 'Grain' },
  { key: 'vignette', label: 'Vignette' },
];

interface Props {
  adjustments: ImageAdjustments;
  /** Throttled live preview update during gesture drag (no history). */
  onLiveAdjust: (key: Key, value: number) => void;
  /** Final commit on gesture end (records in history). */
  onCommitAdjust: (key: Key, value: number) => void;
}

export function SliderPanel({
  adjustments,
  onLiveAdjust,
  onCommitAdjust,
}: Props): React.ReactElement {
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <SliderGroup title="Tone">
        {TONE.map((s) => renderSlider(s, adjustments, onLiveAdjust, onCommitAdjust))}
      </SliderGroup>
      <View style={styles.divider} />
      <SliderGroup title="Color">
        {COLOR_GROUP.map((s) =>
          renderSlider(s, adjustments, onLiveAdjust, onCommitAdjust),
        )}
      </SliderGroup>
      <View style={styles.divider} />
      <SliderGroup title="Effects">
        {EFFECTS.map((s) => renderSlider(s, adjustments, onLiveAdjust, onCommitAdjust))}
      </SliderGroup>
    </ScrollView>
  );
}

function renderSlider(
  def: SliderDef,
  adjustments: ImageAdjustments,
  onLive: (key: Key, value: number) => void,
  onCommit: (key: Key, value: number) => void,
): React.ReactElement {
  const range = ADJUSTMENT_RANGES[def.key];
  return (
    <AdjustmentSlider
      key={def.key}
      label={def.label}
      value={adjustments[def.key]}
      defaultValue={DEFAULT_ADJUSTMENTS[def.key]}
      min={range.min}
      max={range.max}
      onValueChange={(v) => onLive(def.key, v)}
      onValueCommit={(v) => onCommit(def.key, v)}
    />
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    maxHeight: 280,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  content: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
    marginVertical: SPACING.xs,
  },
});
