// ─── camera-screen ──────────────────────────────────────────────────────────
// v1.1 CameraScreen — composes permission flow + viewfinder + post-capture
// (modal OR instant toast) + Settings nav + favorites. Mid-session revoke
// routing per @SEC §7. Hooks: useCameraPermission, useCameraDevice,
// useSettings, usePresets, useCameraFilter, useCameraCapture, useCameraControls.
//
// v2.1 — adds RAW video recording. useCameraRecorder owns the recording
// state machine + videoOutput. Both photoOutput and videoOutput are passed
// to <SkiaCamera> via outputs[]. Mic permission is requested lazily on
// first start of a recording (silent fallback if denied).

import React from 'react';
import {
  AppState,
  type AppStateStatus,
  StyleSheet,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  useCameraDevice,
  useCameraPermission,
  VisionCamera,
} from 'react-native-vision-camera';
import type { SkiaCameraRef } from 'react-native-vision-camera-skia';
import { COLORS } from '../constants/theme';
import type { RootStackParamList } from '../types';
import { PermissionPrePrompt } from '../components/camera/permission-pre-prompt';
import { PermissionDeniedView } from '../components/camera/permission-denied-view';
import { CameraViewfinder } from '../components/camera/camera-viewfinder';
import { PostCaptureModal } from '../components/camera/post-capture-modal';
import { InstantSaveToast } from '../components/camera/instant-save-toast';
import { useCameraFilter } from '../hooks/use-camera-filter';
import { useCameraCapture } from '../hooks/use-camera-capture';
import { useCameraControls } from '../hooks/use-camera-controls';
import { useCameraRecorder } from '../hooks/use-camera-recorder';
import { useMicPermission } from '../hooks/use-mic-permission';
import { useSettings } from '../hooks/use-settings';
import { usePresets } from '../hooks/use-presets';

type CameraStage = 'pre-prompt' | 'denied' | 'live';
type Nav = NativeStackNavigationProp<RootStackParamList, 'Camera'>;

function stageFromStatus(status: string): CameraStage {
  if (status === 'authorized') return 'live';
  if (status === 'not-determined') return 'pre-prompt';
  return 'denied';
}

export function CameraScreen(): React.ReactElement {
  const navigation = useNavigation<Nav>();
  const { status, requestPermission } = useCameraPermission();

  const settings = useSettings();
  const presetsState = usePresets();
  const controls = useCameraControls();
  const device = useCameraDevice(controls.position);

  // PHASE-01-AUDIT (temp): log device caps once per device change so we can
  // record zoomLensSwitchFactors / minZoom / maxZoom on real hardware.
  // Gated under __DEV__ so release builds stay silent (Metro-only diagnostic).
  React.useEffect(() => {
    if (!__DEV__) return;
    if (device == null) return;
    // eslint-disable-next-line no-console
    console.log(
      `[lens-audit] position=${controls.position} ` +
        JSON.stringify({
          id: device.id,
          name: device.localizedName,
          isVirtual: device.isVirtualDevice,
          physicalCount: device.physicalDevices?.length ?? 0,
          minZoom: device.minZoom,
          maxZoom: device.maxZoom,
          switchFactors: device.zoomLensSwitchFactors ?? [],
        }),
    );
  }, [device, controls.position]);

  const [stage, setStage] = React.useState<CameraStage>(() =>
    stageFromStatus(status),
  );
  const [isRequesting, setIsRequesting] = React.useState(false);

  // Favorites + category filter composed AND. Strip surfaces empty-state
  // when the combination yields nothing (e.g. "favorites only" with no
  // favourites in the active category).
  const filteredPresets = React.useMemo(() => {
    const base = settings.favoritesOnly
      ? presetsState.favoritePresets
      : presetsState.presets;
    if (settings.activeCategory === 'all') return base;
    return base.filter((p) => p.category === settings.activeCategory);
  }, [
    settings.favoritesOnly,
    settings.activeCategory,
    presetsState.presets,
    presetsState.favoritePresets,
  ]);

  const filter = useCameraFilter({ presets: filteredPresets });
  const { selectedPreset, setSelectedPreset, colorMatrix, mirrorPreview, frameProcessor } = filter;

  // If filter drops active preset, snap to first remaining.
  React.useEffect(() => {
    if (filteredPresets.length === 0) return;
    if (!filteredPresets.some((p) => p.id === selectedPreset.id)) {
      setSelectedPreset(filteredPresets[0]);
    }
  }, [filteredPresets, selectedPreset.id, setSelectedPreset]);

  React.useEffect(() => {
    mirrorPreview.value = controls.position === 'front';
  }, [controls.position, mirrorPreview]);

  const cameraRef = React.useRef<SkiaCameraRef>(null);
  const capture = useCameraCapture({
    colorMatrix,
    selectedPresetId: selectedPreset.id,
    jpegQuality: settings.jpegQuality,
    exifMode: settings.exifMode,
    relimitedRePrompt: settings.relimitedRePrompt,
  });

  // v2.1 — mic permission + recorder. Audio only enabled if mic granted;
  // otherwise we record silent video.
  const mic = useMicPermission();
  // v2.4 — pass active preset adjustments so the recorder can bake them into
  // the final MP4 via the native AVFoundation grade pipeline. Snapshotting
  // happens inside the hook (at startRecording time) — see use-camera-recorder.ts header.
  const recorder = useCameraRecorder({
    micGranted: mic.granted,
    adjustments: selectedPreset.adjustments,
  });

  // Eagerly request mic permission once camera is live + user enters video
  // mode. iOS 26 fails AVCaptureSession config (`!pri`) if a video output is
  // attached before mic perm is granted, so we MUST resolve mic before we
  // include `recorder.videoOutput` in the SkiaCamera outputs array.
  React.useEffect(() => {
    if (stage !== 'live') return;
    if (controls.captureMode !== 'video') return;
    if (mic.granted) return;
    if (!mic.canRequestPermission) return;
    mic.requestPermission().catch(() => {});
  }, [stage, controls.captureMode, mic]);

  // Build outputs array: photoOutput always; videoOutput attached as soon as
  // mic permission is granted (one-time session reconfigure that moment),
  // then stays attached regardless of captureMode. Toggling photo↔video no
  // longer reconfigures the session — no black flicker on toggle. The first
  // grant still has a small flicker because iOS must rebuild the session to
  // include audio; that's a one-time cost per app session.
  const cameraOutputs = React.useMemo(() => {
    return mic.granted
      ? [capture.photoOutput, recorder.videoOutput]
      : [capture.photoOutput];
  }, [mic.granted, capture.photoOutput, recorder.videoOutput]);

  // Continuous torch — imperative call when state changes (SkiaCamera has
  // no torchMode prop; only the regular <Camera> view exposes it).
  React.useEffect(() => {
    cameraRef.current?.controller?.setTorchMode(controls.torchMode).catch(() => {});
  }, [controls.torchMode]);

  React.useEffect(() => {
    setStage(stageFromStatus(status));
  }, [status]);

  // Mid-session revoke (@SEC §7 / H2) + background-mid-record stop.
  //
  // PERF: previously this effect's dependency array was `[recorder]`. The
  // `recorder` object's identity changes every React render of the screen,
  // including the 1Hz-now-(was-20Hz) `elapsedMs` tick during recording.
  // Each identity flip re-ran the effect → `AppState.removeEventListener` +
  // `addEventListener` 20× per second during recording. Bridge churn was
  // measurable in Instruments under Recording sessions.
  //
  // Fix: stash the latest recorder fields in a ref, depend on an empty array
  // so the listener is registered exactly ONCE for the screen's lifetime.
  // The listener reads from the ref so it always sees fresh values.
  const recorderRef = React.useRef(recorder);
  recorderRef.current = recorder;

  React.useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if (next === 'active') setStage(stageFromStatus(VisionCamera.cameraPermissionStatus));
      // Backgrounding mid-record: stop the recorder so it finalizes the file
      // rather than leaving a half-written .mov on disk.
      const r = recorderRef.current;
      if (next !== 'active' && r.recordingState === 'recording') {
        r.stopRecording().catch(() => {});
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, []);

  const handleRequest = React.useCallback(async () => {
    if (isRequesting) return;
    setIsRequesting(true);
    try {
      setStage((await requestPermission()) ? 'live' : 'denied');
    } finally {
      setIsRequesting(false);
    }
  }, [isRequesting, requestPermission]);

  const handleClose = React.useCallback(() => navigation.navigate('Home'), [navigation]);
  const handleOpenSettings = React.useCallback(() => navigation.navigate('Settings'), [navigation]);

  const handleStartRecording = React.useCallback(async () => {
    // Lazily request mic permission the first time the user records — best
    // user experience (no upfront cold-start mic prompt). If user denies,
    // the recorder hook already gates `enableAudio` on `granted`.
    if (mic.canRequestPermission && !mic.granted) {
      await mic.requestPermission();
    }
    await recorder.startRecording();
  }, [mic, recorder]);

  const handleShutterPress = React.useCallback(() => {
    if (controls.captureMode === 'photo') {
      capture.takePhoto({ flashMode: controls.flashMode });
      return;
    }
    // Video mode — branch on recording state.
    if (recorder.recordingState === 'idle') {
      handleStartRecording();
      return;
    }
    if (recorder.recordingState === 'recording') {
      recorder.stopRecording();
    }
    // 'stopping' / 'processing' / 'saving' — already in flight, ignore.
  }, [
    controls.captureMode,
    controls.flashMode,
    capture,
    recorder,
    handleStartRecording,
  ]);

  const handleModalDone = React.useCallback(() => capture.clearLastCapture(), [capture]);
  const handleModalEdit = React.useCallback(() => {
    if (capture.lastCaptureUri == null) return;
    const uri = capture.lastCaptureUri;
    capture.clearLastCapture();
    navigation.navigate('Editor', { imageUri: uri });
  }, [capture, navigation]);

  if (stage === 'pre-prompt') {
    return <PermissionPrePrompt onRequest={handleRequest} isRequesting={isRequesting} />;
  }
  if (stage === 'denied') {
    return <PermissionDeniedView onClose={handleClose} onUsePhotoInstead={handleClose} />;
  }
  const useInstantToast = settings.postCaptureReview === 'instant';
  // For video, we always use a simple toast (Edit/Editor flow is photo-only
  // for v2.1; v2.2 will introduce a video editor).
  const isVideoMode = controls.captureMode === 'video';
  const showToast = useInstantToast || isVideoMode;

  return (
    <View style={styles.liveRoot}>
      <CameraViewfinder
        device={device}
        position={controls.position}
        cameraRef={cameraRef}
        outputs={cameraOutputs}
        frameProcessor={frameProcessor}
        presets={filteredPresets}
        selectedPreset={selectedPreset}
        onSelectPreset={setSelectedPreset}
        isFavoritePreset={presetsState.isFavorite}
        isCustomPreset={presetsState.isCustom}
        onToggleFavoritePreset={presetsState.toggleFavorite}
        onDeleteCustomPreset={(id) => {
          void presetsState.deleteCustom(id);
        }}
        onShutterPress={handleShutterPress}
        isCapturing={capture.isCapturing}
        lastCaptureUri={capture.lastCaptureUri}
        captureMode={controls.captureMode}
        onSetCaptureMode={controls.setCaptureMode}
        recordingState={recorder.recordingState}
        elapsedMs={recorder.elapsedMs}
        processProgress={recorder.processProgress}
        flashMode={controls.flashMode}
        gridVisible={controls.gridVisible}
        focusPoint={controls.focusPoint}
        aeAfLocked={controls.aeAfLocked}
        zoom={controls.zoom}
        onClose={handleClose}
        onCycleFlash={controls.cycleFlashMode}
        torchMode={controls.torchMode}
        onToggleTorch={controls.toggleTorch}
        onTogglePosition={controls.togglePosition}
        onToggleGrid={controls.toggleGrid}
        onOpenSettings={handleOpenSettings}
        onSetFocusPoint={controls.setFocusPoint}
        onSetAeAfLocked={controls.setAeAfLocked}
      />
      {/* Photo confirmation: modal vs toast per setting. Video: always toast. */}
      {isVideoMode ? (
        <InstantSaveToast
          imageUri={recorder.lastVideoUri}
          presetName="Video"
          onDismiss={recorder.clearLastVideo}
        />
      ) : showToast ? (
        <InstantSaveToast
          imageUri={capture.lastCaptureUri}
          presetName={selectedPreset.name}
          onDismiss={handleModalDone}
        />
      ) : (
        <PostCaptureModal
          visible={capture.lastCaptureUri != null}
          imageUri={capture.lastCaptureUri}
          presetName={selectedPreset.name}
          onDone={handleModalDone}
          onEdit={handleModalEdit}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  liveRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
});
