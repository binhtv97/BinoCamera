// ─── EditorScreen ───────────────────────────────────────────────────────────
// v1.2 host screen. Wires together:
//   • SkiaImageRenderer        — pixel-true preview (fed by liveAdjustments)
//   • EditorTopBar             — close / undo / redo / save-preset / Lưu
//   • EditorPresetList         — builtin + custom preset strip
//   • SliderPanel              — 10 sliders in 3 collapsible groups
//   • SavePresetDialog         — name + persist to usePresets().saveCustom
//
// Live-preview strategy (matches SliderPanel comment):
//   • SliderPanel emits onLiveAdjust ~10x/sec while dragging → updates a
//     local liveAdjustments state used solely for the Skia preview.
//   • SliderPanel emits onCommitAdjust on gesture end → calls
//     setAdjustment which records ONE history entry per drag.
//   • External adjustments changes (preset apply, undo, redo) flow back into
//     liveAdjustments via an effect.

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Dimensions,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRoute, RouteProp, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEditorState } from '../hooks/useEditorState';
import { useExport } from '../hooks/useExport';
import { usePresets } from '../hooks/use-presets';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { ImageAdjustments, RootStackParamList, FilmPreset } from '../types';
import { SkiaImageRenderer } from '../components/filters/SkiaImageRenderer';
import { EditorTopBar } from '../components/editor/editor-top-bar';
import { EditorPresetList } from '../components/editor/editor-preset-list';
import { SliderPanel } from '../components/editor/slider-panel';
import { SavePresetDialog } from '../components/editor/save-preset-dialog';
import { EditorToast } from '../components/editor/editor-toast';

type EditorRouteProp = RouteProp<RootStackParamList, 'Editor'>;

const { width: SCREEN_W } = Dimensions.get('window');
const PREVIEW_HEIGHT = SCREEN_W * 1.0;

export function EditorScreen() {
  const route = useRoute<EditorRouteProp>();
  const navigation = useNavigation();
  const { imageUri } = route.params;

  const {
    state,
    loadImage,
    setAdjustment,
    applyPreset,
    toggleCompare,
    undo,
    redo,
    reset,
    canUndo,
    canRedo,
  } = useEditorState();

  const { exportImage, isExporting } = useExport();
  const { presets, saveCustom } = usePresets();

  // Live-preview adjustments — updated every ~100ms during drag, never
  // pushed into history. Sync from committed state when not dragging.
  const [liveAdjustments, setLiveAdjustments] = useState<ImageAdjustments>(
    state.adjustments,
  );
  useEffect(() => {
    setLiveAdjustments(state.adjustments);
  }, [state.adjustments]);

  // Save-as-preset modal + success toast wiring
  const [dialogVisible, setDialogVisible] = useState(false);
  const [toastKey, setToastKey] = useState(0);
  const [toastText, setToastText] = useState<string | null>(null);

  useEffect(() => {
    loadImage(imageUri);
  }, [imageUri, loadImage]);

  const handleExport = async () => {
    const success = await exportImage(imageUri, state.adjustments);
    if (success) Alert.alert('Đã lưu!', 'Ảnh đã được lưu vào thư viện.');
  };

  const handleLiveAdjust = useCallback((key: keyof ImageAdjustments, value: number) => {
    setLiveAdjustments((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleCommitAdjust = useCallback(
    (key: keyof ImageAdjustments, value: number) => {
      setAdjustment(key, value as ImageAdjustments[typeof key]);
    },
    [setAdjustment],
  );

  // v1.3 array-shaped commits (HSL bands, Tone Curve). One callback per
  // gesture end so undo/redo records exactly one history entry per drag.
  const handleCommitHslArray = useCallback(
    (
      key: 'hslHueShifts' | 'hslSaturations' | 'hslLuminances',
      value: number[],
    ) => {
      setLiveAdjustments((prev) => ({ ...prev, [key]: value }));
      setAdjustment(key, value);
    },
    [setAdjustment],
  );

  const handleCommitToneCurve = useCallback(
    (value: Array<{ input: number; output: number }>) => {
      setLiveAdjustments((prev) => ({ ...prev, toneCurve: value }));
      setAdjustment('toneCurve', value);
    },
    [setAdjustment],
  );

  const handleSelectPreset = useCallback(
    (preset: FilmPreset) => applyPreset(preset.id, preset.adjustments),
    [applyPreset],
  );

  const handleSaveCustom = useCallback(
    async (preset: FilmPreset) => {
      await saveCustom(preset);
    },
    [saveCustom],
  );

  const handleSavedToast = useCallback((name: string) => {
    setDialogVisible(false);
    setToastText(`Saved as ${name}`);
    setToastKey((k) => k + 1);
  }, []);

  const activeName =
    presets.find((p) => p.id === state.activePresetId)?.name ?? 'Edit';
  const showModified = state.isDirty && !state.activePresetId;
  const canSavePreset = state.isDirty;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <EditorTopBar
        title={activeName}
        showModifiedBadge={showModified}
        canUndo={canUndo}
        canRedo={canRedo}
        isExporting={isExporting}
        canSavePreset={canSavePreset}
        onClose={() => navigation.goBack()}
        onUndo={undo}
        onRedo={redo}
        onOpenSavePreset={() => setDialogVisible(true)}
        onExport={handleExport}
      />

      <View style={styles.previewContainer}>
        <SkiaImageRenderer
          imageUri={imageUri}
          adjustments={liveAdjustments}
          isComparing={state.isComparing}
          width={SCREEN_W}
          height={PREVIEW_HEIGHT}
        />

        <TouchableOpacity
          style={styles.compareBtn}
          onPress={toggleCompare}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={state.isComparing ? 'Hide comparison' : 'Compare before and after'}
        >
          <Text style={styles.compareBtnText}>
            {state.isComparing ? '● GỐC | SAU' : '◐ SO SÁNH'}
          </Text>
        </TouchableOpacity>

        <EditorToast
          messageKey={toastKey}
          text={toastText}
          onDismiss={() => setToastText(null)}
        />
      </View>

      <EditorPresetList
        presets={presets}
        activePresetId={state.activePresetId}
        onSelect={handleSelectPreset}
      />

      <SliderPanel
        adjustments={liveAdjustments}
        onLiveAdjust={handleLiveAdjust}
        onCommitAdjust={handleCommitAdjust}
        onCommitArray={handleCommitHslArray}
        onCommitToneCurve={handleCommitToneCurve}
      />

      <View style={styles.bottomBar}>
        <TouchableOpacity
          onPress={reset}
          style={styles.resetBtn}
          accessibilityRole="button"
          accessibilityLabel="Reset all adjustments"
        >
          <Text style={styles.resetBtnText}>Reset</Text>
        </TouchableOpacity>
      </View>

      <SavePresetDialog
        visible={dialogVisible}
        adjustments={state.adjustments}
        onCancel={() => setDialogVisible(false)}
        onSave={handleSaveCustom}
        onSaved={handleSavedToast}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  previewContainer: {
    position: 'relative',
  },
  compareBtn: {
    position: 'absolute',
    bottom: SPACING.md,
    alignSelf: 'center',
    backgroundColor: COLORS.overlay,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  compareBtnText: {
    color: COLORS.textPrimary,
    fontSize: 10,
    letterSpacing: 2,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  resetBtn: {
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  resetBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    letterSpacing: 1,
  },
});
