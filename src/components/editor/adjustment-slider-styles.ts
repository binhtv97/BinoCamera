// ─── adjustment-slider-styles ───────────────────────────────────────────────
// StyleSheet extracted from adjustment-slider.tsx to keep that component
// under the 200-line modularization rule.

import { StyleSheet } from 'react-native';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';

export const TRACK_HEIGHT = 2;
export const HIT_HEIGHT = 40;
export const THUMB_SIZE = 24;
export const THROTTLE_MS = 100;

export const sliderStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    gap: SPACING.sm,
  },
  label: {
    width: 70,
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  hitArea: {
    flex: 1,
    height: HIT_HEIGHT,
    justifyContent: 'center',
    overflow: 'visible',
  },
  track: {
    height: TRACK_HEIGHT,
    backgroundColor: COLORS.border,
    borderRadius: TRACK_HEIGHT / 2,
  },
  tick: {
    position: 'absolute',
    top: HIT_HEIGHT / 2 - 5,
    width: 1,
    height: 10,
    backgroundColor: COLORS.textMuted,
  },
  thumb: {
    position: 'absolute',
    top: HIT_HEIGHT / 2 - THUMB_SIZE / 2,
    left: 0,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.accent,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  value: {
    width: 50,
    textAlign: 'right',
    color: COLORS.textSecondary,
    fontSize: 12,
    fontVariant: ['tabular-nums'] as const,
  },
});
