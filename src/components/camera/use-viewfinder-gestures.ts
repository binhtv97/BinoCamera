// ─── use-viewfinder-gestures ────────────────────────────────────────────────
// Tap-to-focus + long-press AE/AF lock + pinch-to-zoom gestures, scoped to
// the viewfinder surface only. Used by CameraViewfinder; extracted to keep
// that component under the 200-line modularization rule.
//
// Gesture matrix:
//   Tap (≤250ms):       set focus point (or release AE/AF lock if active).
//   Long-press (≥500ms): set focus point + acquire native AE/AF lock via
//                        controller.lockCurrentFocus() + lockCurrentExposure().
//   Pinch (2-finger):    smooth zoom on UI thread via SharedValue, with
//                        throttled imperative controller.setZoom() on JS
//                        thread (~10/s) so the camera physically zooms
//                        during the gesture, not just at end. UI-thread SV
//                        is the source of truth for any UI feedback.
//
// Composition: Race(pinch, Exclusive(longPress, tap)) — pinch wins over
// tap-to-focus when the user puts a second finger down.
//
// Release semantics: per CameraController.nitro.d.ts L256, resetFocus()
// resets ALL 3A modes (focus + exposure + white-balance) back to continuous-
// auto. Single call is sufficient to release the lock acquired by
// lockCurrentFocus() + lockCurrentExposure().

import React from 'react';
import {
  Gesture,
  type ComposedGesture,
} from 'react-native-gesture-handler';
import { runOnJS, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { SkiaCameraRef } from 'react-native-vision-camera-skia';
import type { FocusPoint } from '../../hooks/use-camera-controls';

interface Args {
  cameraRef: React.RefObject<SkiaCameraRef | null>;
  aeAfLocked: boolean;
  onSetFocusPoint: (p: FocusPoint | null) => void;
  onSetAeAfLocked: (v: boolean) => void;
  // Pinch zoom args
  zoom: SharedValue<number>;
  minZoom: number;
  maxZoom: number;
  // JS-thread callback fired with the final clamped zoom value at gesture
  // end; used by the caller to invoke controller.setZoom imperatively.
  onZoomCommit: (value: number) => void;
}

// Throttle window for in-gesture native zoom calls. 16ms = ~60/s — runs
// every gesture frame for smooth zoom. iOS native videoZoomFactor setter
// is cheap; bridge round-trip is the dominant cost. If profiler shows
// queue backlog, raise to 33ms (30/s).
const ZOOM_THROTTLE_MS = 16;

export function useViewfinderGestures({
  cameraRef,
  aeAfLocked,
  onSetFocusPoint,
  onSetAeAfLocked,
  zoom,
  minZoom,
  maxZoom,
  onZoomCommit,
}: Args): ComposedGesture {
  // ── Tap: focus or release lock ───────────────────────────────────────────
  const handleTap = React.useCallback(
    (x: number, y: number) => {
      if (aeAfLocked) {
        onSetAeAfLocked(false);
        onSetFocusPoint(null);
        // resetFocus() clears focus + exposure + WB lock per CameraController
        // d.ts L256. Single call releases all 3A modes back to continuous.
        cameraRef.current?.resetFocus().catch(() => {});
        return;
      }
      onSetFocusPoint({ x, y });
      cameraRef.current?.focusTo({ x, y }).catch(() => {});
    },
    [aeAfLocked, cameraRef, onSetAeAfLocked, onSetFocusPoint],
  );

  // ── Long-press: focus + native AE/AF lock ────────────────────────────────
  const handleLongPress = React.useCallback(
    (x: number, y: number) => {
      onSetFocusPoint({ x, y });
      onSetAeAfLocked(true);
      cameraRef.current?.focusTo({ x, y }).catch(() => {});
      // Imperative controller calls — controller may be undefined briefly
      // after onStarted fires; guard with optional chaining + catch.
      const controller = cameraRef.current?.controller;
      if (controller != null) {
        Promise.all([
          controller.lockCurrentFocus(),
          controller.lockCurrentExposure(),
        ]).catch(() => {});
      }
    },
    [cameraRef, onSetAeAfLocked, onSetFocusPoint],
  );

  // ── Pinch: throttled in-gesture native zoom ──────────────────────────────
  // Stable JS-thread callback; reads `zoom.value` (UI-thread SV) and dispatches
  // controller.setZoom. Called via runOnJS at most every ZOOM_THROTTLE_MS.
  const lastZoomCallAtRef = React.useRef<number>(0);
  const applyZoomNative = React.useCallback(
    (value: number) => {
      cameraRef.current?.controller?.setZoom(value).catch((err) => {
        if (__DEV__) console.warn('[pinch] setZoom error', err);
      });
    },
    [cameraRef],
  );
  const throttledApplyZoom = React.useCallback(
    (value: number) => {
      const now = Date.now();
      if (now - lastZoomCallAtRef.current < ZOOM_THROTTLE_MS) return;
      lastZoomCallAtRef.current = now;
      applyZoomNative(value);
    },
    [applyZoomNative],
  );

  // Shared base-zoom snapshot (UI-thread value). Captured at pinch start,
  // multiplied by event.scale on update. Must be a SharedValue, not a plain
  // ref/object — Gesture worklet onStart/onUpdate run as separate worklet
  // invocations and only SharedValues persist mutations across them.
  const baseZoom = useSharedValue<number>(1);

  return React.useMemo(() => {
    const tap = Gesture.Tap()
      .maxDuration(250)
      .onEnd((e) => {
        'worklet';
        runOnJS(handleTap)(e.x, e.y);
      });

    const longPress = Gesture.LongPress()
      .minDuration(500)
      .onStart((e) => {
        'worklet';
        runOnJS(handleLongPress)(e.x, e.y);
      });

    // Snapshot zoom at gesture start (baseZoom SV); multiply by event.scale
    // on update — pinch event.scale is relative to gesture-begin = 1.0.
    const pinch = Gesture.Pinch()
      .onStart(() => {
        'worklet';
        baseZoom.value = zoom.value;
      })
      .onUpdate((e) => {
        'worklet';
        const next = baseZoom.value * e.scale;
        const clamped = next < minZoom ? minZoom : next > maxZoom ? maxZoom : next;
        zoom.value = clamped;
        // Throttled imperative native zoom during the gesture.
        runOnJS(throttledApplyZoom)(clamped);
      })
      .onEnd(() => {
        'worklet';
        // Final commit — guarantees the native zoom matches the SV even if
        // the last throttled call was skipped.
        runOnJS(onZoomCommit)(zoom.value);
      });

    // Pinch must win over the tap/long-press track when 2 fingers engage.
    return Gesture.Race(pinch, Gesture.Exclusive(longPress, tap));
  }, [handleTap, handleLongPress, throttledApplyZoom, onZoomCommit, zoom, baseZoom, minZoom, maxZoom]);
}
