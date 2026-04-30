// ─── top-bar ────────────────────────────────────────────────────────────────
// P4 top-bar: close (left) + flash + flip + grid (right). Skia Path glyphs
// throughout. Each icon button uses a 32pt visual glyph inside a 44pt hit
// target. Front cam → flash button is dimmed and announces "Flash unavailable
// on front camera".
//
// Layout: anchored to safe-area-top via SPACING.xxl, height 56pt,
// horizontal padding SPACING.md (16pt). Scrim is the parent's job; this
// component renders only the icon group.

import React from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import type { FlashMode, TorchMode } from 'react-native-vision-camera';
import { COLORS, SPACING } from '../../constants/theme';
import { SkiaIcon } from '../ui/skia-icon';
import type { IconName } from '../../constants/icon-paths';
import type { CameraPositionUI } from '../../hooks/use-camera-controls';

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  position: CameraPositionUI;
  flashMode: FlashMode;
  torchMode: TorchMode;
  gridVisible: boolean;
  onClose: () => void;
  onCycleFlash: () => void;
  onToggleTorch: () => void;
  onTogglePosition: () => void;
  onToggleGrid: () => void;
  onOpenSettings: () => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function flashIconName(mode: FlashMode): IconName {
  if (mode === 'on') return 'FlashOn';
  if (mode === 'auto') return 'FlashAuto';
  return 'FlashOff';
}

function flashAccessibilityLabel(mode: FlashMode, isFront: boolean): string {
  if (isFront) return 'Flash unavailable on front camera';
  return `Flash, currently ${mode}`;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function TopBar({
  position,
  flashMode,
  torchMode,
  gridVisible,
  onClose,
  onCycleFlash,
  onToggleTorch,
  onTogglePosition,
  onToggleGrid,
  onOpenSettings,
}: Props): React.ReactElement {
  const isFront = position === 'front';

  return (
    <View style={styles.bar} pointerEvents="box-none">
      {/* Left — close */}
      <TouchableOpacity
        style={styles.iconBtn}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close camera"
        accessibilityHint="Returns to home"
      >
        <SkiaIcon name="Close" size={22} color={COLORS.textPrimary} />
      </TouchableOpacity>

      {/* Right group — flash, grid, flip */}
      <View style={styles.rightGroup}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={isFront ? undefined : onCycleFlash}
          disabled={isFront}
          accessibilityRole="button"
          accessibilityLabel={flashAccessibilityLabel(flashMode, isFront)}
          accessibilityHint="Toggles flash mode"
          accessibilityState={{ disabled: isFront }}
        >
          <SkiaIcon
            name={flashIconName(flashMode)}
            size={22}
            color={
              isFront
                ? COLORS.textMuted
                : flashMode === 'off'
                ? COLORS.textPrimary
                : COLORS.accent
            }
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={isFront ? undefined : onToggleTorch}
          disabled={isFront}
          accessibilityRole="button"
          accessibilityLabel={
            isFront
              ? 'Torch unavailable on front camera'
              : torchMode === 'on'
              ? 'Torch on'
              : 'Torch off'
          }
          accessibilityHint="Toggles continuous flashlight"
          accessibilityState={{ selected: torchMode === 'on', disabled: isFront }}
        >
          <SkiaIcon
            name="Torch"
            size={22}
            color={
              isFront
                ? COLORS.textMuted
                : torchMode === 'on'
                ? COLORS.accent
                : COLORS.textPrimary
            }
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onToggleGrid}
          accessibilityRole="button"
          accessibilityLabel={gridVisible ? 'Grid on' : 'Grid off'}
          accessibilityHint="Toggles rule-of-thirds grid"
          accessibilityState={{ selected: gridVisible }}
        >
          <SkiaIcon
            name="Grid"
            size={22}
            color={gridVisible ? COLORS.accent : COLORS.textPrimary}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onTogglePosition}
          accessibilityRole="button"
          accessibilityLabel="Switch camera"
          accessibilityHint="Switches between front and back camera"
        >
          <SkiaIcon name="FlipCamera" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onOpenSettings}
          accessibilityRole="button"
          accessibilityLabel="Open settings"
          accessibilityHint="Opens app settings"
        >
          <SkiaIcon name="Gear" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: SPACING.xxl,
    left: 0,
    right: 0,
    height: 56,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
