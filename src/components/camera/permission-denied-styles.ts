// ─── permission-denied-styles ───────────────────────────────────────────────
// StyleSheet extracted from permission-denied-view.tsx to keep that file
// under the 200-line cap.

import { StyleSheet } from 'react-native';
import { COLORS, BORDER_RADIUS, SPACING } from '../../constants/theme';

export const permissionDeniedStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  closeBtn: {
    position: 'absolute',
    top: SPACING.xxl,
    left: SPACING.md,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  content: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 360,
    alignSelf: 'center',
  },
  glyphFrame: {
    width: 72,
    height: 72,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 2,
    borderColor: COLORS.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
    flexDirection: 'row',
  },
  glyphChar: { fontSize: 32 },
  glyphSlash: {
    position: 'absolute',
    fontSize: 40,
    color: COLORS.error,
    fontWeight: '700',
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
    marginBottom: SPACING.md,
  },
  primaryCta: {
    backgroundColor: COLORS.accent,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xl,
    borderRadius: BORDER_RADIUS.md,
    minHeight: 48,
    minWidth: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.md,
  },
  primaryText: { color: '#0A0A0A', fontSize: 16, fontWeight: '600' },
  secondaryCta: {
    minHeight: 44,
    paddingVertical: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: COLORS.textSecondary, fontSize: 14 },
  secondaryCtaBordered: {
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xl,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    minHeight: 48,
    minWidth: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBorderedText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
});
