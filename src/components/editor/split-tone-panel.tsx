// ─── split-tone-panel ─────────────────────────────────────────────────────
// v1.3 — two side-by-side colour groups (SHADOWS + HIGHLIGHTS). Each group
// has a hue slider (0..360°, gradient track) + an amount slider (0..1).
// Dragging emits both live (~10/s throttle) and commit (gesture end) so the
// host's throttled state pattern is preserved exactly.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ImageAdjustments } from '../../types';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { AdjustmentSlider } from './adjustment-slider';
import { HueSlider } from './hue-slider';

type Bucket = 'shadow' | 'highlight';

interface Props {
  adjustments: ImageAdjustments;
  onLive: (key: keyof ImageAdjustments, value: number) => void;
  onCommit: (key: keyof ImageAdjustments, value: number) => void;
}

export function SplitTonePanel({
  adjustments,
  onLive,
  onCommit,
}: Props): React.ReactElement {
  const shadowHue    = adjustments.splitToneShadowHue    ?? 0;
  const shadowSat    = adjustments.splitToneShadowSat    ?? 0;
  const highlightHue = adjustments.splitToneHighlightHue ?? 0;
  const highlightSat = adjustments.splitToneHighlightSat ?? 0;

  const reset = (which: Bucket) => {
    if (which === 'shadow') {
      onCommit('splitToneShadowHue', 0);
      onCommit('splitToneShadowSat', 0);
    } else {
      onCommit('splitToneHighlightHue', 0);
      onCommit('splitToneHighlightSat', 0);
    }
  };

  return (
    <View style={styles.row}>
      <ToneGroup
        title="Shadows"
        hue={shadowHue}
        sat={shadowSat}
        onHueLive={(v) => onLive('splitToneShadowHue', v)}
        onHueCommit={(v) => onCommit('splitToneShadowHue', v)}
        onSatLive={(v) => onLive('splitToneShadowSat', v)}
        onSatCommit={(v) => onCommit('splitToneShadowSat', v)}
        onReset={() => reset('shadow')}
      />
      <ToneGroup
        title="Highlights"
        hue={highlightHue}
        sat={highlightSat}
        onHueLive={(v) => onLive('splitToneHighlightHue', v)}
        onHueCommit={(v) => onCommit('splitToneHighlightHue', v)}
        onSatLive={(v) => onLive('splitToneHighlightSat', v)}
        onSatCommit={(v) => onCommit('splitToneHighlightSat', v)}
        onReset={() => reset('highlight')}
      />
    </View>
  );
}

interface ToneGroupProps {
  title: string;
  hue: number;
  sat: number;
  onHueLive: (v: number) => void;
  onHueCommit: (v: number) => void;
  onSatLive: (v: number) => void;
  onSatCommit: (v: number) => void;
  onReset: () => void;
}

function ToneGroup({
  title, hue, sat,
  onHueLive, onHueCommit,
  onSatLive, onSatCommit,
  onReset,
}: ToneGroupProps): React.ReactElement {
  const swatch = sat > 0
    ? `hsl(${Math.round(hue)}, ${Math.round(sat * 100)}%, 50%)`
    : COLORS.surfaceElevated;

  return (
    <View style={styles.group}>
      <View style={styles.headerRow}>
        <View style={[styles.swatch, { backgroundColor: swatch }]} />
        <Text style={styles.title}>{title.toUpperCase()}</Text>
        <TouchableOpacity
          onPress={onReset}
          accessibilityRole="button"
          accessibilityLabel={`Reset ${title}`}
          style={styles.resetBtn}
        >
          <Text style={styles.resetText}>Reset</Text>
        </TouchableOpacity>
      </View>
      <HueSlider
        value={hue}
        onLive={onHueLive}
        onCommit={onHueCommit}
      />
      <AdjustmentSlider
        label="Amount"
        value={sat}
        defaultValue={0}
        min={0}
        max={1}
        onValueChange={onSatLive}
        onValueCommit={onSatCommit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: SPACING.sm, paddingTop: SPACING.xs },
  group: { flex: 1, gap: SPACING.xs },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  swatch: {
    width: 14,
    height: 14,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '600',
  },
  resetBtn: { paddingHorizontal: SPACING.xs },
  resetText: { color: COLORS.textMuted, fontSize: 10 },
});
