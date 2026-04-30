// ─── save-preset-dialog-styles ──────────────────────────────────────────────
// StyleSheet extracted from save-preset-dialog.tsx to keep that component
// under the 200-line modularization rule.

import { StyleSheet } from 'react-native';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';

export const dialogStyles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  scrimHit: { ...StyleSheet.absoluteFillObject },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.md,
    padding: SPACING.lg,
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '600' as const,
  },
  body: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  input: {
    marginTop: SPACING.xs,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    borderRadius: BORDER_RADIUS.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    fontSize: 14,
    letterSpacing: 1.5,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  error: {
    color: COLORS.error,
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  btn: {
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.sm,
    minWidth: 80,
    alignItems: 'center',
  },
  btnSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  btnSecondaryText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500' as const,
  },
  btnPrimary: {
    backgroundColor: COLORS.accent,
  },
  btnPrimaryText: {
    color: COLORS.background,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  btnDisabled: {
    opacity: 0.4,
  },
});
