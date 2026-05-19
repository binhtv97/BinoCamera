// ─── editor-top-bar ─────────────────────────────────────────────────────────
// Top bar for EditorScreen. Hosts: close button, screen title (active preset
// name + Modified badge), undo/redo, save-as-preset trigger, save-photo.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, SPACING } from '../../constants/theme';

interface Props {
  title: string;
  showModifiedBadge: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isExporting: boolean;
  isSharing: boolean;
  canSavePreset: boolean;
  onClose: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenSavePreset: () => void;
  onExport: () => void;
  onShare: () => void;
}

// Memoised — EditorScreen re-renders ~10× per second during slider drags,
// but this top bar's props (title / badges / canUndo / canRedo / callbacks)
// only change on preset apply or undo/redo. All callbacks are stabilised
// upstream via useCallback so shallow equality matches.
export const EditorTopBar = React.memo(function EditorTopBar({
  title,
  showModifiedBadge,
  canUndo,
  canRedo,
  isExporting,
  isSharing,
  canSavePreset,
  onClose,
  onUndo,
  onRedo,
  onOpenSavePreset,
  onExport,
  onShare,
}: Props): React.ReactElement {
  return (
    <View style={styles.topBar}>
      <TouchableOpacity
        onPress={onClose}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Close editor"
      >
        <Text style={styles.btn}>✕</Text>
      </TouchableOpacity>

      <View style={styles.titleWrap}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {showModifiedBadge && <Text style={styles.modified}>· MODIFIED</Text>}
      </View>

      <View style={styles.right}>
        <TouchableOpacity
          onPress={onUndo}
          disabled={!canUndo}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Undo"
          accessibilityState={{ disabled: !canUndo }}
        >
          <Text style={[styles.btn, !canUndo && styles.disabled]}>↩</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onRedo}
          disabled={!canRedo}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Redo"
          accessibilityState={{ disabled: !canRedo }}
        >
          <Text style={[styles.btn, !canRedo && styles.disabled]}>↪</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onOpenSavePreset}
          disabled={!canSavePreset}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Save as preset"
          accessibilityState={{ disabled: !canSavePreset }}
        >
          <Text
            style={[
              styles.btn,
              styles.presetBtn,
              !canSavePreset && styles.disabled,
            ]}
          >
            +
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onShare}
          disabled={isExporting || isSharing}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Share photo"
          accessibilityHint="Saves and opens the system share sheet"
          accessibilityState={{ disabled: isExporting || isSharing }}
        >
          <Text
            style={[
              styles.btn,
              styles.shareBtn,
              (isExporting || isSharing) && styles.disabled,
            ]}
          >
            {isSharing ? '…' : '↗'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onExport}
          disabled={isExporting || isSharing}
          accessibilityRole="button"
          accessibilityLabel="Save photo"
          accessibilityState={{ disabled: isExporting || isSharing }}
        >
          <Text style={[styles.btn, styles.saveBtn]}>
            {isExporting ? '...' : 'Lưu'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: SPACING.xs,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 3,
    textTransform: 'uppercase',
  },
  modified: {
    color: COLORS.accent,
    fontSize: 9,
    letterSpacing: 1.5,
    fontWeight: '600',
  },
  btn: {
    color: COLORS.textSecondary,
    fontSize: 16,
    padding: SPACING.xs,
  },
  presetBtn: {
    color: COLORS.accent,
    fontSize: 22,
    fontWeight: '300',
    lineHeight: 22,
  },
  shareBtn: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '500',
    lineHeight: 22,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  iconBtn: { padding: SPACING.xs },
  disabled: { opacity: 0.25 },
  saveBtn: {
    color: COLORS.accent,
    fontWeight: '600',
    fontSize: 15,
  },
});
