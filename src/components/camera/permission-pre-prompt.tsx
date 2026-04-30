// ─── permission-pre-prompt ──────────────────────────────────────────────────
// UX State 1 — camera permission not yet requested. Full-screen explainer
// with a tone-preview swatch row (skin/sky/grass/neutral) and a primary
// "Allow camera access" CTA that triggers the system permission alert.
//
// Animation: opacity-only crossfade per UX Reduce-Motion spec. The view
// itself does not animate; the parent CameraScreen swaps between
// pre-prompt → live with a fade transition handled at the navigation level.
// We simply respect Reduce Motion by avoiding any non-opacity transforms here.

import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS, BORDER_RADIUS, SPACING } from '../../constants/theme';

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  onRequest: () => void | Promise<void>;
  isRequesting: boolean;
}

// ─── Tone swatches (skin / sky / grass / neutral) ───────────────────────────
// 4 small chips that hint at the colour grading promise (matches the Macbeth
// patch palette referenced in QA visual-regression spec).

const TONE_SWATCHES: ReadonlyArray<{ key: string; color: string }> = [
  { key: 'skin', color: '#D4AA7D' },    // skin tone (Portra warm)
  { key: 'sky', color: '#7DAFC9' },     // sky blue
  { key: 'grass', color: '#7DAF8A' },   // healthy green
  { key: 'neutral', color: '#888888' }, // 50% grey
];

// ─── Component ───────────────────────────────────────────────────────────────

export function PermissionPrePrompt({ onRequest, isRequesting }: Props): React.ReactElement {
  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Ready when you are</Text>
        <Text style={styles.subtitle}>
          Tap allow to start shooting with film looks applied to the live preview.
        </Text>

        <View
          style={styles.swatchRow}
          accessibilityRole="image"
          accessibilityLabel="Tone preview: skin, sky, grass, neutral"
        >
          {TONE_SWATCHES.map((s) => (
            <View key={s.key} style={[styles.swatch, { backgroundColor: s.color }]} />
          ))}
        </View>
      </View>

      <TouchableOpacity
        style={styles.cta}
        onPress={onRequest}
        disabled={isRequesting}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Allow camera access"
        accessibilityHint="Opens the system prompt to grant camera permission"
      >
        {isRequesting ? (
          <ActivityIndicator color={COLORS.background} />
        ) : (
          <Text style={styles.ctaText}>Allow camera access</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: SPACING.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    alignItems: 'center',
    maxWidth: 320,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.xl,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.xxl,
  },
  swatch: {
    width: 32,
    height: 32,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cta: {
    position: 'absolute',
    bottom: SPACING.xxl,
    left: SPACING.xl,
    right: SPACING.xl,
    backgroundColor: COLORS.accent,
    paddingVertical: SPACING.md,
    borderRadius: BORDER_RADIUS.md,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  ctaText: {
    color: COLORS.background,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});
