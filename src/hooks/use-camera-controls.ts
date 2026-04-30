// ─── use-camera-controls ─────────────────────────────────────────────────────
// P4 — owns transient camera UI state: flash mode, position (front/back),
// grid visibility, focus point, AE/AF lock, zoom level.
//
// Persists nothing. Each mount of CameraScreen starts fresh per the UX rev
// 2026-04-30 spec (no Settings screen in v1).
//
// Flash mode cycle: off → auto → on → off
// Position: 'back' | 'front'  — affects useCameraDevice + flash availability
// Focus point: { x, y } in view coords; non-null when reticle visible
// AE/AF locked: true when long-press lock active; tap-anywhere-to-release
// Zoom: stored as a Reanimated SharedValue so the pinch worklet can mutate
//   it on the UI thread without React re-renders. JS-thread imperative
//   `controller.setZoom(...)` calls are throttled by the gestures hook;
//   the SV remains the source of truth for any UI feedback (e.g. zoom pill).
//   Initial value = 1.0 (neutral); per-device clamp via [minZoom, maxZoom]
//   is applied at the gesture site since v5 vision-camera dropped
//   `device.neutralZoom`.

import { useCallback, useState } from 'react';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { FlashMode, TorchMode } from 'react-native-vision-camera';

// ─── Types ───────────────────────────────────────────────────────────────────

export type CameraPositionUI = 'back' | 'front';

/** v2.1 — explicit photo/video toggle. No tap-and-hold heuristic. */
export type CaptureMode = 'photo' | 'video';

export interface FocusPoint {
  x: number;
  y: number;
}

export interface UseCameraControls {
  // Flash
  flashMode: FlashMode;
  cycleFlashMode: () => void;
  // Position (flip)
  position: CameraPositionUI;
  togglePosition: () => void;
  // Grid overlay
  gridVisible: boolean;
  toggleGrid: () => void;
  // Focus point (tap-to-focus reticle anchor; null = no reticle)
  focusPoint: FocusPoint | null;
  setFocusPoint: (p: FocusPoint | null) => void;
  // AE/AF lock — long-press locks; tap viewfinder releases
  aeAfLocked: boolean;
  setAeAfLocked: (v: boolean) => void;
  // Zoom (SharedValue; UI-thread mutation by pinch worklet, JS-thread set
  // by `setZoom`). Default = 1.0; clamping happens at the gesture site
  // since per-device min/max isn't known here without the device handle.
  zoom: SharedValue<number>;
  setZoom: (v: number) => void;
  // Continuous torch — separate from flash (flash fires only at capture).
  // Toggle for video / low-light preview.
  torchMode: TorchMode;
  toggleTorch: () => void;
  // v2.1 — capture mode (photo vs video). Persisted across flip per spec
  // (front cam supports both modes).
  captureMode: CaptureMode;
  setCaptureMode: (mode: CaptureMode) => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Off → Auto → On → Off — matches UX wireframes flash glyph cycle.
const FLASH_CYCLE: ReadonlyArray<FlashMode> = ['off', 'auto', 'on'];

function nextFlashMode(current: FlashMode): FlashMode {
  const idx = FLASH_CYCLE.indexOf(current);
  return FLASH_CYCLE[(idx + 1) % FLASH_CYCLE.length];
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useCameraControls(): UseCameraControls {
  const [flashMode, setFlashMode] = useState<FlashMode>('off');
  const [position, setPosition] = useState<CameraPositionUI>('back');
  const [gridVisible, setGridVisible] = useState<boolean>(false);
  const [focusPoint, setFocusPointState] = useState<FocusPoint | null>(null);
  const [aeAfLocked, setAeAfLockedState] = useState<boolean>(false);
  const [torchMode, setTorchMode] = useState<TorchMode>('off');
  const [captureMode, setCaptureModeState] = useState<CaptureMode>('photo');
  const zoom = useSharedValue<number>(1);

  // ── Flash ─────────────────────────────────────────────────────────────────
  const cycleFlashMode = useCallback(() => {
    setFlashMode((prev) => nextFlashMode(prev));
  }, []);

  // ── Position (flip) ──────────────────────────────────────────────────────
  // Front cam can't use flash; force flash to off when flipping to front so
  // the next capture call doesn't pass an unsupported flashMode.
  // Also reset zoom to 1.0 — the new device may have a different minZoom
  // (e.g. front cam typically minZoom=1; back triple-cam minZoom=0.5).
  const togglePosition = useCallback(() => {
    setPosition((prev) => {
      const next: CameraPositionUI = prev === 'back' ? 'front' : 'back';
      if (next === 'front') setFlashMode('off');
      return next;
    });
    // Releasing AE/AF lock on flip per UX rev 2026-04-30 unresolved Q3.
    setAeAfLockedState(false);
    setFocusPointState(null);
    setTorchMode('off');  // front cam typically lacks torch
    zoom.value = 1;
  }, [zoom]);

  // ── Torch ────────────────────────────────────────────────────────────────
  const toggleTorch = useCallback(() => {
    setTorchMode((m) => (m === 'on' ? 'off' : 'on'));
  }, []);

  // ── Grid ─────────────────────────────────────────────────────────────────
  const toggleGrid = useCallback(() => {
    setGridVisible((v) => !v);
  }, []);

  // ── Focus point ──────────────────────────────────────────────────────────
  const setFocusPoint = useCallback((p: FocusPoint | null) => {
    setFocusPointState(p);
  }, []);

  // ── AE/AF lock ───────────────────────────────────────────────────────────
  const setAeAfLocked = useCallback((v: boolean) => {
    setAeAfLockedState(v);
  }, []);

  // ── Capture mode ─────────────────────────────────────────────────────────
  // Plain pass-through setter; do NOT reset on flip-to-front per spec
  // (front cam supports both photo and video).
  const setCaptureMode = useCallback((mode: CaptureMode) => {
    setCaptureModeState(mode);
  }, []);

  // ── Zoom ─────────────────────────────────────────────────────────────────
  // JS-thread setter; mutates the SV. The pinch worklet writes directly
  // to `zoom.value` on the UI thread. Per-device clamp is applied at the
  // gesture site (where minZoom/maxZoom are known).
  const setZoom = useCallback(
    (v: number) => {
      zoom.value = v;
    },
    [zoom],
  );

  return {
    flashMode,
    cycleFlashMode,
    position,
    togglePosition,
    gridVisible,
    toggleGrid,
    focusPoint,
    setFocusPoint,
    aeAfLocked,
    setAeAfLocked,
    zoom,
    setZoom,
    torchMode,
    toggleTorch,
    captureMode,
    setCaptureMode,
  };
}
