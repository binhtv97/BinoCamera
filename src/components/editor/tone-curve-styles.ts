// ─── tone-curve-styles ─────────────────────────────────────────────────────
// Styles + sizing constants extracted from tone-curve-editor.tsx to keep that
// component under the 200-line modularization rule.

import { StyleSheet } from 'react-native';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';

export const TC_SIZE = 240;
export const TC_PAD = 12;
export const TC_PLOT = TC_SIZE - TC_PAD * 2;
export const TC_HANDLE_R = 10;

export const tcStyles = StyleSheet.create({
  wrap: { gap: SPACING.xs, alignItems: 'center' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: TC_SIZE,
  },
  title: {
    color: COLORS.textSecondary,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '600',
  },
  coords: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontVariant: ['tabular-nums'] as const,
  },
  resetText: { color: COLORS.textMuted, fontSize: 10 },
  canvasFrame: {
    width: TC_SIZE,
    height: TC_SIZE,
    backgroundColor: COLORS.background,
    borderRadius: BORDER_RADIUS.sm,
    overflow: 'hidden',
  },
  canvas: { width: TC_SIZE, height: TC_SIZE },
  hit: {
    position: 'absolute',
    width: TC_HANDLE_R * 4,
    height: TC_HANDLE_R * 4,
    borderRadius: TC_HANDLE_R * 2,
  },
});
