// ─── tone-curve-editor ──────────────────────────────────────────────────────
// v1.3 — 240×240 Skia canvas with 4 draggable anchor points.
//
// Performance: minimum-render design.
//   • Anchors stored as screen-pixel SharedValues (no [0..1]→pixel
//     derivation per frame).
//   • Skia <Circle> cx/cy props receive SharedValues directly — Skia
//     subscribes worklet-side, no useDerivedValue wrapper.
//   • Single useDerivedValue for the SkPath (one allocation per frame is
//     unavoidable; PathBuilder reused via outer ref to dodge GC).
//   • Zero React state changes during drag. activeIdx held in a JS-thread
//     ref purely for the gesture-end commit lookup.
//   • HitArea wrapper re-uses Reanimated transform style; no React layout.
//
// React.memo wraps the component so any spurious re-render of the parent
// (slider-panel, EditorScreen) cannot recompute the gesture array or
// rebind GestureDetectors mid-drag.

import React, { useCallback, useMemo, useRef } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import {
  Canvas,
  Path,
  Rect,
  Skia,
  Circle,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { COLORS } from '../../constants/theme';
import { IDENTITY_TONE_CURVE } from '../../constants/defaults';
import {
  tcStyles as s,
  TC_HANDLE_R as HR,
  TC_PAD as PAD,
  TC_PLOT as PLOT,
} from './tone-curve-styles';

type Anchor = { input: number; output: number };

interface Props {
  value: Anchor[] | undefined;
  onCommit: (next: Anchor[]) => void;
}

// Convert input [0..1] → screen-x pixel; output [0..1] → screen-y pixel.
const toX = (i: number): number => PAD + i * PLOT;
const toY = (o: number): number => PAD + (1 - o) * PLOT;
const fromX = (px: number): number => (px - PAD) / PLOT;
const fromY = (py: number): number => 1 - (py - PAD) / PLOT;

function clampW(v: number, lo: number, hi: number): number {
  'worklet';
  return Math.max(lo, Math.min(hi, v));
}

export const ToneCurveEditor = React.memo(function ToneCurveEditor({
  value, onCommit,
}: Props): React.ReactElement {
  const initial = useMemo<Anchor[]>(
    () =>
      value != null && value.length === 4
        ? value
        : (IDENTITY_TONE_CURVE as Anchor[]),
    [value],
  );

  // 4 anchors as SharedValues holding SCREEN-PIXEL coords.
  const ax0 = useSharedValue(toX(initial[0].input));
  const ay0 = useSharedValue(toY(initial[0].output));
  const ax1 = useSharedValue(toX(initial[1].input));
  const ay1 = useSharedValue(toY(initial[1].output));
  const ax2 = useSharedValue(toX(initial[2].input));
  const ay2 = useSharedValue(toY(initial[2].output));
  const ax3 = useSharedValue(toX(initial[3].input));
  const ay3 = useSharedValue(toY(initial[3].output));

  const xs = [ax0, ax1, ax2, ax3];
  const ys = [ay0, ay1, ay2, ay3];

  // Sync external value changes (preset apply, undo, redo) into the SVs.
  React.useEffect(() => {
    ax0.value = toX(initial[0].input); ay0.value = toY(initial[0].output);
    ax1.value = toX(initial[1].input); ay1.value = toY(initial[1].output);
    ax2.value = toX(initial[2].input); ay2.value = toY(initial[2].output);
    ax3.value = toX(initial[3].input); ay3.value = toY(initial[3].output);
  }, [initial, ax0, ay0, ax1, ay1, ax2, ay2, ax3, ay3]);

  // Curve path: single Skia.Path REUSED across frames via `reset()`. The
  // previous version `Skia.Path.Make()`'d a new path each derivation — over
  // a 5s drag at UI-frame rate that's 150+ host objects holding native
  // memory. The header comment claimed reuse but the code didn't actually
  // do it. Now it does: one Path for the component's lifetime, reset on
  // each derivation.
  const pathRef = useRef<ReturnType<typeof Skia.Path.Make> | null>(null);
  if (pathRef.current === null) {
    pathRef.current = Skia.Path.Make();
  }
  const path = useDerivedValue(() => {
    const px = [ax0.value, ax1.value, ax2.value, ax3.value];
    const py = [ay0.value, ay1.value, ay2.value, ay3.value];
    const p = pathRef.current!;
    p.reset();
    p.moveTo(px[0], py[0]);
    for (let i = 0; i < 3; i++) {
      const x0 = px[i], y0 = py[i];
      const x1 = px[i + 1], y1 = py[i + 1];
      const dx = (x1 - x0) / 3;
      p.cubicTo(x0 + dx, y0, x1 - dx, y1, x1, y1);
    }
    return p;
  });

  // Dispose the reused path when the curve editor unmounts.
  React.useEffect(() => {
    return () => {
      pathRef.current?.dispose?.();
      pathRef.current = null;
    };
  }, []);

  // Commit on gesture end. Held in a ref so the gesture closure doesn't
  // depend on changing state.
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const handleEnd = useCallback(() => {
    onCommitRef.current([
      { input: fromX(ax0.value), output: fromY(ay0.value) },
      { input: fromX(ax1.value), output: fromY(ay1.value) },
      { input: fromX(ax2.value), output: fromY(ay2.value) },
      { input: fromX(ax3.value), output: fromY(ay3.value) },
    ]);
  }, [ax0, ay0, ax1, ay1, ax2, ay2, ax3, ay3]);

  // Gesture-start snapshots so we use translation deltas, not HitArea-local
  // event coords. e.x/e.y from Gesture.Pan are relative to the GestureDetector
  // view (HitArea) which has its own transform — using them directly creates
  // a positional feedback loop. e.translationX/Y are gesture-frame absolute
  // deltas from gesture start and are unaffected by HitArea movement.
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const gestures = useMemo(
    () =>
      [0, 1, 2, 3].map((i) => {
        const ownX = xs[i];
        const ownY = ys[i];
        const leftX = i === 0 ? null : xs[i - 1];
        const rightX = i === 3 ? null : xs[i + 1];
        return Gesture.Pan()
          .minDistance(0)
          .onBegin(() => {
            'worklet';
            startX.value = ownX.value;
            startY.value = ownY.value;
          })
          .onUpdate((e) => {
            'worklet';
            const minPx = leftX == null ? PAD : leftX.value + 6;
            const maxPx = rightX == null ? PAD + PLOT : rightX.value - 6;
            ownX.value = clampW(startX.value + e.translationX, minPx, maxPx);
            ownY.value = clampW(startY.value + e.translationY, PAD, PAD + PLOT);
          })
          .onEnd(() => {
            'worklet';
            runOnJS(handleEnd)();
          });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const reset = () => {
    ax0.value = toX(IDENTITY_TONE_CURVE[0].input);
    ay0.value = toY(IDENTITY_TONE_CURVE[0].output);
    ax1.value = toX(IDENTITY_TONE_CURVE[1].input);
    ay1.value = toY(IDENTITY_TONE_CURVE[1].output);
    ax2.value = toX(IDENTITY_TONE_CURVE[2].input);
    ay2.value = toY(IDENTITY_TONE_CURVE[2].output);
    ax3.value = toX(IDENTITY_TONE_CURVE[3].input);
    ay3.value = toY(IDENTITY_TONE_CURVE[3].output);
    onCommit(IDENTITY_TONE_CURVE.map((p) => ({ ...p })));
  };

  return (
    <View style={s.wrap}>
      <View style={s.headerRow}>
        <Text style={s.title}>TONE CURVE</Text>
        <Text style={s.coords}>drag a point</Text>
        <TouchableOpacity onPress={reset} accessibilityRole="button">
          <Text style={s.resetText}>Reset</Text>
        </TouchableOpacity>
      </View>

      <View style={s.canvasFrame}>
        <Canvas style={s.canvas}>
          <Rect x={PAD} y={PAD} width={PLOT} height={PLOT} color={COLORS.surface} />
          {[1, 2, 3].map((i) => (
            <React.Fragment key={`g-${i}`}>
              <Rect x={PAD + (PLOT * i) / 4} y={PAD}
                width={1} height={PLOT} color={COLORS.border} />
              <Rect x={PAD} y={PAD + (PLOT * i) / 4}
                width={PLOT} height={1} color={COLORS.border} />
            </React.Fragment>
          ))}
          <Path path={path} color={COLORS.accent} style="stroke" strokeWidth={2} />
          {/* Pass SharedValues directly — Skia subscribes worklet-side. */}
          <Circle cx={ax0} cy={ay0} r={HR} color={COLORS.textPrimary} />
          <Circle cx={ax1} cy={ay1} r={HR} color={COLORS.textPrimary} />
          <Circle cx={ax2} cy={ay2} r={HR} color={COLORS.textPrimary} />
          <Circle cx={ax3} cy={ay3} r={HR} color={COLORS.textPrimary} />
        </Canvas>

        <GestureDetector gesture={gestures[0]}>
          <HitArea cx={ax0} cy={ay0} />
        </GestureDetector>
        <GestureDetector gesture={gestures[1]}>
          <HitArea cx={ax1} cy={ay1} />
        </GestureDetector>
        <GestureDetector gesture={gestures[2]}>
          <HitArea cx={ax2} cy={ay2} />
        </GestureDetector>
        <GestureDetector gesture={gestures[3]}>
          <HitArea cx={ax3} cy={ay3} />
        </GestureDetector>
      </View>
    </View>
  );
});

function HitArea({ cx, cy }: { cx: SharedValue<number>; cy: SharedValue<number> }) {
  const aStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: cx.value - HR * 2 },
      { translateY: cy.value - HR * 2 },
    ],
  }));
  return (
    <Animated.View
      style={[s.hit, { left: 0, top: 0 }, aStyle]}
      accessibilityRole="adjustable"
      accessibilityLabel="Tone curve anchor"
    />
  );
}
