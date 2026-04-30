// ─── post-capture-modal ─────────────────────────────────────────────────────
// P4 review modal — replaces P3 debug toast. Photo already saved on entry
// (auto-save model per UX wireframes). 4s auto-dismiss → Done. Slide-up
// from bottom; Reduce Motion: fade-only. VoiceOver announces "Photo saved..."
// on appearance.

import React from 'react';
import {
  AccessibilityInfo,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';

// ─── Constants ───────────────────────────────────────────────────────────────

const AUTO_DISMISS_MS = 4000;
const SLIDE_DISTANCE = 360;
const FADE_DURATION_MS = 220;

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  visible: boolean;
  imageUri: string | null;
  presetName: string;
  onDone: () => void;
  onEdit: () => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function PostCaptureModal({
  visible,
  imageUri,
  presetName,
  onDone,
  onEdit,
}: Props): React.ReactElement | null {
  const translateY = useSharedValue(SLIDE_DISTANCE);
  const opacity = useSharedValue(0);
  const reduceMotion = useReduceMotion();

  // Animate in/out + auto-dismiss + VoiceOver announce on visibility flip.
  React.useEffect(() => {
    const dur = { duration: FADE_DURATION_MS };
    if (visible && imageUri != null) {
      if (reduceMotion) translateY.value = 0;
      else translateY.value = withTiming(0, dur);
      opacity.value = withTiming(1, dur);
      AccessibilityInfo.announceForAccessibility(
        'Photo saved. Tap Done to dismiss or Edit to refine.',
      );
      const t = setTimeout(onDone, AUTO_DISMISS_MS);
      return () => clearTimeout(t);
    }
    if (!reduceMotion) translateY.value = withTiming(SLIDE_DISTANCE, dur);
    opacity.value = withTiming(0, dur);
    return undefined;
  }, [visible, imageUri, reduceMotion, onDone, opacity, translateY]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  if (imageUri == null) return null;

  return (
    <Animated.View
      style={[styles.sheet, sheetStyle]}
      pointerEvents={visible ? 'box-none' : 'none'}
    >
      <View style={styles.row}>
        <Image source={{ uri: imageUri }} style={styles.thumb} />
        <View style={styles.text}>
          <Text style={styles.savedLine} numberOfLines={1}>
            Saved to Photos
          </Text>
          <Text style={styles.preset} numberOfLines={1}>
            {presetName}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.btnSecondary}
          onPress={onEdit}
          accessibilityRole="button"
          accessibilityLabel="Edit photo"
          accessibilityHint="Opens this photo in the editor"
        >
          <Text style={styles.btnSecondaryText}>Edit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.btnPrimary}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done"
          accessibilityHint="Dismisses review and returns to the viewfinder"
        >
          <Text style={styles.btnPrimaryText}>Done</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    bottom: SPACING.lg + 24,    // sits above safe area + a touch of breathing room
    padding: SPACING.md,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  thumb: {
    width: 96,
    height: 96,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.surface,
  },
  text: {
    flex: 1,
  },
  savedLine: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 4,
  },
  preset: {
    color: COLORS.textSecondary,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  btnPrimary: {
    flex: 1,
    height: 44,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimaryText: {
    color: COLORS.background,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  btnSecondary: {
    flex: 1,
    height: 44,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSecondaryText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
});
