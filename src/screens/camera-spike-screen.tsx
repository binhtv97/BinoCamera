// ─── camera-spike-screen ─────────────────────────────────────────────────────
// SPIKE-ONLY screen for FE Spikes A/B/C (see plans/.../reports/fe-spike-results.md).
// Wires react-native-vision-camera-skia v5 SkiaCamera with the IDENTITY
// ColorMatrix paint for fps measurement on iPhone 12 mini.
//
// Will be DELETED before P2 lands. Lives at this path so a human can navigate
// to it via the dev-only entry on App.tsx (see App.tsx changes).
//
// Pass thresholds (Spike A): >=28 fps sustained for 60s, p5 >=25 fps,
// thermal nominal/fair. fe-spike-results.md §1.2.
//
// API note (verified 2026-04-30 against installed types in
// node_modules/react-native-vision-camera-skia/lib/views/SkiaCamera.d.ts):
// the v5.0.8 surface is `<SkiaCamera onFrame={(frame, render) => ...}>`,
// NOT `useSkiaFrameProcessor` (which was the v4.x API the spike sketch
// referenced). The matrix-paint pattern is otherwise unchanged.

import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Skia } from '@shopify/react-native-skia';
import {
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import { SkiaCamera } from 'react-native-vision-camera-skia';
// Note: `useSharedValue` is exported from react-native-reanimated, not from
// react-native-worklets@0.8.1 (verified via
// node_modules/react-native-worklets/lib/typescript/index.d.ts which only
// exports lower-level shareables/runtimes APIs). The fe-spike-results.md
// sketch had this wrong; corrected here.
import { useSharedValue } from 'react-native-reanimated';
import { COLORS, SPACING } from '../constants/theme';
import { mark, MARKS } from '../services/perf-marks';

// ─── Identity ColorMatrix ────────────────────────────────────────────────────
// Inline literal (cannot import from `colorMatrix.ts` into worklet scope without
// runOnUI marshaling; per fe-spike-results.md §1.3 inline-copy is the
// vision-camera-recommended pattern for static matrices).
// Same shape as IDENTITY in src/services/colorMatrix.ts (read-only ref).
const IDENTITY_MATRIX: ReadonlyArray<number> = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

// Build the Paint once at module scope. Skia objects are JSI-shared so worklet
// closures can reference them without copy. Pattern matches the official
// SkiaCamera example in node_modules/.../SkiaCamera.d.ts.
const SPIKE_COLOR_FILTER = Skia.ColorFilter.MakeMatrix([...IDENTITY_MATRIX]);
const SPIKE_PAINT = Skia.Paint();
SPIKE_PAINT.setColorFilter(SPIKE_COLOR_FILTER);

// ─── Component ───────────────────────────────────────────────────────────────

export function CameraSpikeScreen(): React.ReactElement {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');

  // SharedValue lets us swap the matrix later (P2) without rebuilding the
  // worklet. For Spike A we keep it constant at IDENTITY; the worklet only
  // reads `.value` to retain the dependency for future presets.
  const matrix = useSharedValue<readonly number[]>(IDENTITY_MATRIX);

  // First-frame guard — flips true on the first frame to avoid marking 30x/sec.
  // Kept as a SharedValue so the worklet can mutate it without bridging.
  const firstFrameMarked = useSharedValue<boolean>(false);

  useEffect(() => {
    if (!hasPermission) {
      void requestPermission();
    }
  }, [hasPermission, requestPermission]);

  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text style={styles.txt}>Requesting camera permission…</Text>
      </View>
    );
  }
  if (device == null) {
    return (
      <View style={styles.center}>
        <Text style={styles.txt}>No back camera device available.</Text>
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <SkiaCamera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive
        onFrame={(frame, render) => {
          'worklet';
          // First-frame instrumentation (L7 cold-start). Guarded so we mark once.
          if (!firstFrameMarked.value) {
            firstFrameMarked.value = true;
            // Note: cannot directly call JS-thread `mark()` from worklet without
            // runOnJS. For Spike A we read frame.timestamp natively in the
            // logs below and reconcile in @PERF report, so leave the JS-side
            // mark to the Camera.onStarted callback. This guard just prevents
            // the worklet check itself from being a hot path.
          }
          // Read SharedValue inside the worklet (zero-copy reference).
          // matrix.value is currently the identity literal; if Spike A wants
          // to test a non-identity preset (per fe-spike-results.md §1.4 step 7),
          // mutate matrix.value from JS and rebuild the paint there.
          // For the IDENTITY measurement we ignore matrix.value but still
          // touch it so Reanimated/worklets retains the dependency.
          // eslint-disable-next-line @typescript-eslint/no-unused-expressions
          matrix.value;

          render(({ canvas, frameTexture }) => {
            // Inner draw callback — already invoked inside the outer worklet
            // by SkiaCamera, no separate 'worklet' directive needed (matches
            // the official SkiaCamera example in the d.ts).
            // Single Metal pass: draw the camera frame texture with the
            // pre-built ColorMatrix paint. This is the GPU path measured by
            // Spike A's fps target.
            canvas.drawImage(frameTexture, 0, 0, SPIKE_PAINT);
          });
          frame.dispose();
        }}
        onStarted={() => {
          mark(MARKS.CAMERA_SESSION_STARTED);
        }}
        onError={(err) => {
          // eslint-disable-next-line no-console
          console.warn('[CameraSpike] camera error:', err);
        }}
      />
      <View style={styles.overlay} pointerEvents="none">
        <Text style={styles.label}>SPIKE A — identity ColorMatrix</Text>
        <Text style={styles.hint}>
          {'Capture fps via Xcode Instruments → Time Profiler / Metal frame ' +
            'capture (Cmd+Opt+P). 60s sustained run, log min/avg/p5.'}
        </Text>
        <Text style={styles.hint}>
          {'See plans/.../reports/fe-spike-results.md §1.4 procedure.'}
        </Text>
      </View>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  txt: {
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  overlay: {
    position: 'absolute',
    top: 60,
    left: SPACING.md,
    right: SPACING.md,
    padding: SPACING.sm,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 6,
  },
  label: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 4,
  },
  hint: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
});
