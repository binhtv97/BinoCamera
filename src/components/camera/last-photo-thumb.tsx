// ─── last-photo-thumb ───────────────────────────────────────────────────────
// P4 bottom-left thumbnail showing the most recent capture in this session.
// Tap → opens iOS Photos app via deep link `photos-redirect://`. If that
// scheme can't be opened, falls back to settings (best-effort, no-op on
// failure).
//
// Hidden when no capture has happened yet (lastCaptureUri == null) so the
// shutter row stays visually balanced (UX wireframes specify an invisible
// spacer for the right slot — we follow the same idea on the left).

import React from 'react';
import {
  Image,
  Linking,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS, BORDER_RADIUS } from '../../constants/theme';
import { SkiaIcon } from '../ui/skia-icon';

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  lastCaptureUri: string | null;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function openPhotosApp(): Promise<void> {
  try {
    const can = await Linking.canOpenURL('photos-redirect://');
    if (can) {
      await Linking.openURL('photos-redirect://');
      return;
    }
    // Fallback for older iOS / odd configs — open Settings as best-effort.
    await Linking.openURL('app-settings:');
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[LastPhotoThumb] Could not open Photos app:', e);
  }
}

// ─── Component ───────────────────────────────────────────────────────────────

export function LastPhotoThumb({
  lastCaptureUri,
}: Props): React.ReactElement {
  if (lastCaptureUri == null) {
    return (
      <View style={[styles.wrap, styles.placeholder]} pointerEvents="none">
        <SkiaIcon
          name="ImagePlaceholder"
          size={20}
          color={COLORS.textMuted}
        />
      </View>
    );
  }

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <TouchableOpacity
        onPress={openPhotosApp}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="View captured photo in Photos app"
      >
        <Image source={{ uri: lastCaptureUri }} style={styles.thumb} />
      </TouchableOpacity>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: 56,            // 24pt above safe-area bottom; slightly above shutter base
    left: 24,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  placeholder: {
    width: 48,
    height: 48,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: 'rgba(20,20,20,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
