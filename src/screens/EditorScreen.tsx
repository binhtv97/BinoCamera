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

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { shareImage } from '../services/share-service';
import { applyTransform, type TransformOps } from '../services/crop-service';
import { tapLight, tapMedium, notifySuccess } from '../services/haptics';
import { File } from 'expo-file-system';
import { SkiaImageRenderer } from '../components/filters/SkiaImageRenderer';
import { EditorTopBar } from '../components/editor/editor-top-bar';
import { EditorPresetList } from '../components/editor/editor-preset-list';
import { CropOverlay } from '../components/editor/crop-overlay';
import { PresetCategoryTabs } from '../components/presets/preset-category-tabs';
import { SliderPanel } from '../components/editor/slider-panel';
import { SavePresetDialog } from '../components/editor/save-preset-dialog';
import { EditorToast } from '../components/editor/editor-toast';
import { useSettings } from '../hooks/use-settings';
import { Image as RNImage } from 'react-native';

type EditorRouteProp = RouteProp<RootStackParamList, 'Editor'>;

const { width: SCREEN_W } = Dimensions.get('window');
const PREVIEW_HEIGHT = SCREEN_W * 1.0;

export function EditorScreen() {
  const route = useRoute<EditorRouteProp>();
  const navigation = useNavigation();
  const initialImageUri = route.params.imageUri;

  // Crop produces a new local JPEG; subsequent edits operate on that URI
  // instead of the original. We track previous crop temps so the next crop
  // can clean them up — bounded cache footprint regardless of how many
  // times the user re-crops.
  const [imageUri, setImageUri] = useState<string>(initialImageUri);
  const cropTempUris = React.useRef<string[]>([]);

  // Image dimensions — needed by the crop overlay's fit math. Resolved
  // asynchronously via RNImage.getSize.
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    RNImage.getSize(
      imageUri,
      (w, h) => { if (!cancelled) setImageDims({ w, h }); },
      () => { if (!cancelled) setImageDims(null); },
    );
    return () => { cancelled = true; };
  }, [imageUri]);

  // Cleanup any crop temps when the editor unmounts.
  useEffect(() => {
    return () => {
      for (const u of cropTempUris.current) {
        try { const f = new File(u); if (f.exists) f.delete(); } catch { /* best-effort */ }
      }
      cropTempUris.current = [];
    };
  }, []);

  const [cropMode, setCropMode] = useState(false);
  const [isCropApplying, setIsCropApplying] = useState(false);

  const {
    state,
    loadImage,
    setAdjustment,
    applyPreset,
    markActivePreset,
    toggleCompare,
    undo,
    redo,
    reset,
    canUndo,
    canRedo,
  } = useEditorState();

  const { exportImage, isExporting } = useExport();
  const { presets, saveCustom } = usePresets();
  const { activeCategory } = useSettings();

  // Apply category filter to preset list — keeps Editor preset strip in sync
  // with the Camera screen's tabs (both consume the same persisted setting).
  const visiblePresets = useMemo(
    () =>
      activeCategory === 'all'
        ? presets
        : presets.filter((p) => p.category === activeCategory),
    [presets, activeCategory],
  );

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

  // Reset adjustments on the ORIGINAL route imageUri only — not on local
  // crop swaps. Cropping replaces imageUri but the user expects their grade
  // (presets / slider tweaks) to carry over to the cropped photo.
  useEffect(() => {
    loadImage(initialImageUri);
  }, [initialImageUri, loadImage]);

  // useCallback so EditorTopBar (memoised below) doesn't reconcile every
  // slider tick. Depends only on imageUri + the latest committed adjustments.
  const handleExport = useCallback(async () => {
    const success = await exportImage(imageUri, state.adjustments);
    if (success) {
      notifySuccess();
      Alert.alert('Đã lưu!', 'Ảnh đã được lưu vào thư viện.');
    }
  }, [exportImage, imageUri, state.adjustments]);

  // Share = save to library AND open iOS share sheet on the same file.
  // Re-uses the grade pipeline via useExport so the shared bytes match the
  // saved bytes exactly. afterSave runs the Share.share() call BEFORE
  // useExport cleans up cache, so the file is guaranteed to exist when iOS
  // hands it to the picked target app (Instagram, Messages, ...).
  const [isSharing, setIsSharing] = useState(false);
  const handleShare = useCallback(async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      await exportImage(imageUri, state.adjustments, {
        afterSave: async (savedUri) => {
          await shareImage(savedUri);
        },
      });
    } finally {
      setIsSharing(false);
    }
  }, [isSharing, exportImage, imageUri, state.adjustments]);

  // Stable handlers for EditorTopBar — inline arrows would defeat the memo.
  const handleClose = useCallback(() => navigation.goBack(), [navigation]);
  const handleOpenSavePreset = useCallback(() => {
    tapLight();
    setDialogVisible(true);
  }, []);
  const handleCloseSavePreset = useCallback(() => setDialogVisible(false), []);
  const handleClearToast = useCallback(() => setToastText(null), []);

  // Light haptic on navigational state changes (undo/redo/reset/compare).
  // Subtle — these are common interactions so we don't want them buzzy.
  const handleUndo = useCallback(() => { tapLight(); undo(); }, [undo]);
  const handleRedo = useCallback(() => { tapLight(); redo(); }, [redo]);
  const handleReset = useCallback(() => { tapLight(); reset(); }, [reset]);
  const handleToggleCompare = useCallback(() => {
    tapLight();
    toggleCompare();
  }, [toggleCompare]);

  const handleLiveAdjust = useCallback((key: keyof ImageAdjustments, value: number) => {
    setLiveAdjustments((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleCommitAdjust = useCallback(
    (key: keyof ImageAdjustments, value: number) => {
      tapLight();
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
    (preset: FilmPreset) => {
      tapLight();
      applyPreset(preset.id, preset.adjustments);
    },
    [applyPreset],
  );

  // ── Crop mode handlers ────────────────────────────────────────────────────
  const handleOpenCrop = useCallback(() => {
    tapLight();
    setCropMode(true);
  }, []);
  const handleCancelCrop = useCallback(() => {
    tapLight();
    setCropMode(false);
  }, []);
  const handleApplyCrop = useCallback(
    async (ops: TransformOps) => {
      if (isCropApplying) return;
      // No-op transform → just close, don't write a new file.
      if (!ops.crop && !ops.rotateDeg && !ops.flipHorizontal) {
        setCropMode(false);
        return;
      }
      setIsCropApplying(true);
      try {
        const result = await applyTransform(imageUri, ops);
        // Track previous crop temp (NOT the original picker URI) for cleanup
        // on next crop or unmount.
        if (imageUri !== initialImageUri) {
          cropTempUris.current.push(imageUri);
        }
        setImageUri(result.uri);
        setImageDims({ w: result.width, h: result.height });
        notifySuccess();
        setCropMode(false);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[EditorScreen] crop failed:', e);
        Alert.alert('Crop failed', e instanceof Error ? e.message : 'Unknown error.');
      } finally {
        setIsCropApplying(false);
      }
    },
    [isCropApplying, imageUri, initialImageUri],
  );

  const handleSaveCustom = useCallback(
    async (preset: FilmPreset) => {
      await saveCustom(preset);
      // Settle the editor into the just-saved preset so the title bar shows
      // the new preset name instead of "MODIFIED". The user just named these
      // exact adjustments — they should no longer be "modified relative to
      // nothing", they're "the preset named X". This also stops re-saves
      // from generating an endlessly-growing chain of identical custom presets.
      markActivePreset(preset.id);
      tapMedium();
    },
    [saveCustom, markActivePreset],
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

  // Crop mode overlays the full screen; render it instead of the normal
  // editor chrome so the user has the whole viewport to work with.
  if (cropMode) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <CropOverlay
          imageUri={imageUri}
          imageWidth={imageDims?.w ?? 1}
          imageHeight={imageDims?.h ?? 1}
          onApply={handleApplyCrop}
          onCancel={handleCancelCrop}
          isApplying={isCropApplying}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <EditorTopBar
        title={activeName}
        showModifiedBadge={showModified}
        canUndo={canUndo}
        canRedo={canRedo}
        isExporting={isExporting}
        isSharing={isSharing}
        canSavePreset={canSavePreset}
        onClose={handleClose}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenSavePreset={handleOpenSavePreset}
        onExport={handleExport}
        onShare={handleShare}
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
          onPress={handleToggleCompare}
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
          onDismiss={handleClearToast}
        />
      </View>

      <PresetCategoryTabs variant="surface" />
      <EditorPresetList
        presets={visiblePresets}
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
          onPress={handleReset}
          style={styles.resetBtn}
          accessibilityRole="button"
          accessibilityLabel="Reset all adjustments"
        >
          <Text style={styles.resetBtnText}>Reset</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleOpenCrop}
          style={styles.cropBtn}
          accessibilityRole="button"
          accessibilityLabel="Crop and rotate"
        >
          <Text style={styles.cropBtnText}>Crop ✂</Text>
        </TouchableOpacity>
      </View>

      <SavePresetDialog
        visible={dialogVisible}
        adjustments={state.adjustments}
        onCancel={handleCloseSavePreset}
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
    justifyContent: 'space-between',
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
  cropBtn: {
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.accent,
    backgroundColor: 'rgba(201,169,110,0.08)',
  },
  cropBtnText: {
    color: COLORS.accent,
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
  },
});
