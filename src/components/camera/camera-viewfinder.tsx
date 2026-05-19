// ─── camera-viewfinder ───────────────────────────────────────────────────────
// Composes <SkiaCamera> + chrome. v2.1 — adds photo/video mode toggle + RAW
// video recording UI. The shutter button branches on captureMode. While
// recording, top bar / preset strip / mode toggle are dimmed and disabled.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import type {
  CameraDevice, CameraOutput, Constraint, FlashMode, TorchMode,
} from 'react-native-vision-camera';
import { SkiaCamera, type SkiaCameraRef } from 'react-native-vision-camera-skia';
import { COLORS } from '../../constants/theme';
import type { FilmPreset } from '../../types';
import type { SharedValue } from 'react-native-reanimated';
import type { SkiaFrameProcessor } from '../../hooks/use-camera-filter';
import type { CameraPositionUI, CaptureMode, FocusPoint } from '../../hooks/use-camera-controls';
import type { RecordingState } from '../../hooks/use-camera-recorder';
import { TopBar } from './top-bar';
import { PresetStrip } from './preset-strip';
import { PresetCategoryTabs } from '../presets/preset-category-tabs';
import { ShutterButton } from './shutter-button';
import { VideoShutterButton } from './video-shutter-button';
import { LastPhotoThumb } from './last-photo-thumb';
import { GridOverlay } from './grid-overlay';
import { FocusReticle } from './focus-reticle';
import { AeAfLockPill } from './ae-af-lock-pill';
import { ZoomLevelPill } from './zoom-level-pill';
import { ModeToggle } from './mode-toggle';
import { RecordingIndicator } from './recording-indicator';
import { useViewfinderGestures } from './use-viewfinder-gestures';

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  device: CameraDevice | null | undefined;
  position: CameraPositionUI;
  cameraRef: React.RefObject<SkiaCameraRef | null>;
  outputs: CameraOutput[];
  frameProcessor: SkiaFrameProcessor;
  presets: FilmPreset[];
  selectedPreset: FilmPreset;
  onSelectPreset: (preset: FilmPreset) => void;
  isFavoritePreset: (presetId: string) => boolean;
  isCustomPreset: (presetId: string) => boolean;
  onToggleFavoritePreset: (presetId: string) => void;
  onDeleteCustomPreset?: (presetId: string) => void;
  onShutterPress: () => void;
  isCapturing: boolean;
  lastCaptureUri: string | null;
  captureMode: CaptureMode;
  onSetCaptureMode: (mode: CaptureMode) => void;
  recordingState: RecordingState;
  elapsedMs: number;
  /** Post-process progress in [0,1]. Surfaced via the RecordingIndicator. */
  processProgress: number;
  flashMode: FlashMode;
  torchMode: TorchMode;
  gridVisible: boolean;
  focusPoint: FocusPoint | null;
  aeAfLocked: boolean;
  zoom: SharedValue<number>;
  onClose: () => void;
  onCycleFlash: () => void;
  onToggleTorch: () => void;
  onTogglePosition: () => void;
  onToggleGrid: () => void;
  onOpenSettings: () => void;
  onSetFocusPoint: (p: FocusPoint | null) => void;
  onSetAeAfLocked: (v: boolean) => void;
}

// 30fps per @PERF L1; v5 uses constraints[] (no v4 format/fps prop).
const PREVIEW_CONSTRAINTS: Constraint[] = [{ fps: 30 }];

// Dim + disable tap-through for chrome blocks during recording. Uses
// StyleSheet.absoluteFill so the wrapper doesn't collapse to 0 height —
// otherwise children with absolute `bottom: N` positioning render off-
// screen because there's no containing block to position against.
function DimBlock({ disabled, children }: { disabled: boolean; children: React.ReactNode }) {
  return (
    <View
      style={[StyleSheet.absoluteFill, disabled ? styles.dimmed : null]}
      pointerEvents={disabled ? 'none' : 'box-none'}
    >
      {children}
    </View>
  );
}

// ─── Component ───────────────────────────────────────────────────────────────

export function CameraViewfinder(props: Props): React.ReactElement {
  const { device, cameraRef, aeAfLocked, zoom, onSetFocusPoint, onSetAeAfLocked, captureMode, recordingState, elapsedMs, processProgress } = props;
  const isRecording = recordingState === 'recording' || recordingState === 'stopping';
  const isProcessing = recordingState === 'processing';
  // Keep chrome dimmed during processing too — the user can't interact with
  // shutter while the native grade is running and we want a coherent "busy" surface.
  const chromeDisabled = isRecording || isProcessing;

  // Pinch zoom commit: dispatch native setZoom on JS thread when gesture ends.
  const handleZoomCommit = React.useCallback(
    (value: number) => {
      cameraRef.current?.controller?.setZoom(value).catch(() => {});
    },
    [cameraRef],
  );

  const composedGesture = useViewfinderGestures({
    cameraRef,
    aeAfLocked,
    onSetFocusPoint,
    onSetAeAfLocked,
    zoom,
    minZoom: device?.minZoom ?? 1,
    // Cap practical max at 10× even though some iPhone telephotos report 175×
    // digital max — usable framing degrades fast past 10×.
    maxZoom: Math.min(device?.maxZoom ?? 1, 10),
    onZoomCommit: handleZoomCommit,
  });

  const handleReticleClear = React.useCallback(() => {
    if (!aeAfLocked) onSetFocusPoint(null);
  }, [aeAfLocked, onSetFocusPoint]);

  if (device == null) {
    return (
      <View style={styles.center}>
        <Text style={styles.fallback}>No camera available.</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* The gesture detector wraps the preview only — chrome below absorbs
          its own taps via TouchableOpacity / FlatList. */}
      <GestureDetector gesture={composedGesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <SkiaCamera
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            device={device}
            isActive
            outputs={props.outputs}
            constraints={PREVIEW_CONSTRAINTS}
            onFrame={props.frameProcessor}
            enablePhysicalBufferRotation
            onError={(err) => {
              // eslint-disable-next-line no-console
              console.warn('[CameraViewfinder] camera error:', err);
            }}
          />
        </View>
      </GestureDetector>

      <GridOverlay visible={props.gridVisible} />
      <FocusReticle point={props.focusPoint} onClear={handleReticleClear} />
      <AeAfLockPill visible={aeAfLocked} />
      <ZoomLevelPill zoom={zoom} />

      <RecordingIndicator
        visible={isRecording || isProcessing}
        state={
          isProcessing
            ? 'processing'
            : recordingState === 'stopping'
              ? 'stopping'
              : 'recording'
        }
        elapsedMs={elapsedMs}
        progress={processProgress}
      />

      <DimBlock disabled={chromeDisabled}>
        <TopBar
          position={props.position} flashMode={props.flashMode} torchMode={props.torchMode}
          gridVisible={props.gridVisible} onClose={props.onClose} onCycleFlash={props.onCycleFlash}
          onToggleTorch={props.onToggleTorch} onTogglePosition={props.onTogglePosition}
          onToggleGrid={props.onToggleGrid} onOpenSettings={props.onOpenSettings}
        />
      </DimBlock>

      <DimBlock disabled={chromeDisabled}>
        <View style={styles.categoryTabsWrap} pointerEvents="box-none">
          <PresetCategoryTabs variant="overlay" />
        </View>
        <PresetStrip
          presets={props.presets} selectedPreset={props.selectedPreset}
          onSelect={props.onSelectPreset} isFavorite={props.isFavoritePreset}
          isCustom={props.isCustomPreset} onToggleFavorite={props.onToggleFavoritePreset}
          onDeleteCustom={props.onDeleteCustomPreset}
        />
      </DimBlock>

      <ModeToggle mode={captureMode} onChange={props.onSetCaptureMode} disabled={chromeDisabled} />

      {captureMode === 'photo' ? (
        <ShutterButton onPress={props.onShutterPress} isCapturing={props.isCapturing} />
      ) : (
        <VideoShutterButton
          onPress={props.onShutterPress}
          isRecording={isRecording}
          disabled={
            recordingState === 'saving' ||
            recordingState === 'stopping' ||
            recordingState === 'processing'
          }
        />
      )}
      {captureMode === 'photo' ? <LastPhotoThumb lastCaptureUri={props.lastCaptureUri} /> : null}
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  fallback: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  dimmed: {
    opacity: 0.4,
  },
  // Sits just above the preset strip (strip is bottom: 124, height 110 ⇒
  // top at 234 from bottom). Tabs themselves are ~34pt tall.
  categoryTabsWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 234,
  },
});
