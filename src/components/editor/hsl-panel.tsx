// ─── hsl-panel ────────────────────────────────────────────────────────────
// v1.3 — 8 colour band tabs + 3 sliders (Hue / Saturation / Luminance) for the
// active band. Slider values are -1..1 each; the SkSL shader maps them to
// ±60° hue shift, ±100% sat scale, ±0.3 lum offset.
//
// Commits whole arrays (length 8) per gesture end so undo/redo treats one
// drag = one history step, matching the rest of the editor.

import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ImageAdjustments } from '../../types';
import {
  COLORS, SPACING, BORDER_RADIUS,
} from '../../constants/theme';
import {
  HSL_BAND_COLORS,
  HSL_BAND_NAMES,
  IDENTITY_HSL,
} from '../../constants/defaults';
import { AdjustmentSlider } from './adjustment-slider';

type ArrayKey = 'hslHueShifts' | 'hslSaturations' | 'hslLuminances';
type Channel = 'hue' | 'sat' | 'lum';

interface Props {
  adjustments: ImageAdjustments;
  /** Commits a whole 8-vec for the named field. Once per gesture end. */
  onCommitArray: (key: ArrayKey, value: number[]) => void;
}

const CHANNEL_TO_KEY: Record<Channel, ArrayKey> = {
  hue: 'hslHueShifts',
  sat: 'hslSaturations',
  lum: 'hslLuminances',
};

export function HslPanel({
  adjustments,
  onCommitArray,
}: Props): React.ReactElement {
  const [bandIdx, setBandIdx] = useState(0);

  const hueArr = adjustments.hslHueShifts   ?? IDENTITY_HSL;
  const satArr = adjustments.hslSaturations ?? IDENTITY_HSL;
  const lumArr = adjustments.hslLuminances  ?? IDENTITY_HSL;

  // Live-only SharedState: we mirror the active value in component state so
  // dragging is responsive but we don't fire setAdjustment until commit.
  // (Throttled live updates use AdjustmentSlider's onValueChange — those
  // values flow through the panel's local-only reducer below.)
  const [draftHue, setDraftHue] = useState<number[]>(() => [...hueArr]);
  const [draftSat, setDraftSat] = useState<number[]>(() => [...satArr]);
  const [draftLum, setDraftLum] = useState<number[]>(() => [...lumArr]);

  // Sync drafts when prop arrays change externally (preset apply / undo).
  React.useEffect(() => { setDraftHue([...hueArr]); }, [hueArr]);
  React.useEffect(() => { setDraftSat([...satArr]); }, [satArr]);
  React.useEffect(() => { setDraftLum([...lumArr]); }, [lumArr]);

  const updateDraft = (channel: Channel, idx: number, v: number) => {
    if (channel === 'hue') {
      setDraftHue((prev) => withIdx(prev, idx, v));
    } else if (channel === 'sat') {
      setDraftSat((prev) => withIdx(prev, idx, v));
    } else {
      setDraftLum((prev) => withIdx(prev, idx, v));
    }
  };

  const commit = (channel: Channel, idx: number, v: number) => {
    const key = CHANNEL_TO_KEY[channel];
    const base = channel === 'hue' ? draftHue
              : channel === 'sat' ? draftSat
              : draftLum;
    const next = withIdx(base, idx, v);
    onCommitArray(key, next);
  };

  const reset = () => {
    onCommitArray('hslHueShifts',   [...IDENTITY_HSL]);
    onCommitArray('hslSaturations', [...IDENTITY_HSL]);
    onCommitArray('hslLuminances',  [...IDENTITY_HSL]);
  };

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
      >
        {HSL_BAND_NAMES.map((n, i) => (
          <TouchableOpacity
            key={n}
            onPress={() => setBandIdx(i)}
            style={[
              styles.tab,
              i === bandIdx && styles.tabActive,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${n} band`}
            accessibilityState={{ selected: i === bandIdx }}
          >
            <View
              style={[
                styles.tabSwatch,
                { backgroundColor: HSL_BAND_COLORS[i] },
                i === bandIdx && styles.tabSwatchActive,
              ]}
            />
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.bandHeader}>
        <Text style={styles.bandLabel}>{HSL_BAND_NAMES[bandIdx]}</Text>
        <TouchableOpacity onPress={reset} accessibilityRole="button">
          <Text style={styles.resetText}>Reset all</Text>
        </TouchableOpacity>
      </View>
      <AdjustmentSlider
        label="Hue"
        value={draftHue[bandIdx] ?? 0}
        defaultValue={0}
        min={-1}
        max={1}
        onValueChange={(v) => updateDraft('hue', bandIdx, v)}
        onValueCommit={(v) => commit('hue', bandIdx, v)}
      />
      <AdjustmentSlider
        label="Sat"
        value={draftSat[bandIdx] ?? 0}
        defaultValue={0}
        min={-1}
        max={1}
        onValueChange={(v) => updateDraft('sat', bandIdx, v)}
        onValueCommit={(v) => commit('sat', bandIdx, v)}
      />
      <AdjustmentSlider
        label="Lum"
        value={draftLum[bandIdx] ?? 0}
        defaultValue={0}
        min={-1}
        max={1}
        onValueChange={(v) => updateDraft('lum', bandIdx, v)}
        onValueCommit={(v) => commit('lum', bandIdx, v)}
      />
    </View>
  );
}

function withIdx(arr: number[], idx: number, v: number): number[] {
  const next = arr.slice();
  next[idx] = v;
  return next;
}

const styles = StyleSheet.create({
  wrap: { gap: SPACING.xs },
  tabs: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  tab: {
    width: 32, height: 32,
    borderRadius: BORDER_RADIUS.full,
    alignItems: 'center', justifyContent: 'center',
  },
  tabActive: {
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  tabSwatch: {
    width: 18, height: 18,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1, borderColor: COLORS.border,
  },
  tabSwatchActive: { width: 22, height: 22 },
  bandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xs,
  },
  bandLabel: {
    color: COLORS.textPrimary,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  resetText: { color: COLORS.textMuted, fontSize: 10 },
});
