// ─── crop-overlay ───────────────────────────────────────────────────────────
// In-editor crop + rotate + flip overlay. Replaces the slider panel temporarily
// while the user is cropping. Calls `onApply(transform)` with the chosen
// operations and `onCancel()` if the user backs out.
//
// Layout (full-screen):
//   ┌─ top bar: Cancel / Done ─────────────────────────────────────┐
//   │                                                              │
//   │   image + crop rect (corner-drag + center-pan)               │
//   │                                                              │
//   ├─ aspect chips: Free / 1:1 / 4:5 / 3:4 / 16:9 ───────────────┤
//   │   action row: Rotate 90° / Flip H / Reset                    │
//   └──────────────────────────────────────────────────────────────┘
//
// Implementation notes:
//   • Crop rect stored as SharedValues (x, y, w, h) in DISPLAY-pixel coords
//     relative to the image's drawn rect. Corner pans mutate them on the
//     UI thread for 60fps responsiveness.
//   • Aspect ratio: when set, corner pans constrain the dragged edge so
//     w/h stays at the locked ratio.
//   • Rotation: applied visually via CSS transform on the <Image>, then
//     baked into the output by expo-image-manipulator via `applyTransform`.
//   • Final crop coords are converted from display pixels → normalized
//     [0..1] before passing to the service so DPI / aspect-of-display drops
//     out of the math.

import React, {
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import {
  ASPECT_RATIOS,
  type AspectRatio,
  type TransformOps,
} from '../../services/crop-service';
import { selection as hapticSelection, tapLight } from '../../services/haptics';

interface Props {
  imageUri: string;
  /** Source image dimensions in pixels. */
  imageWidth: number;
  imageHeight: number;
  onApply: (ops: TransformOps) => void;
  onCancel: () => void;
  isApplying?: boolean;
}

const HANDLE_SIZE = 24;
const EDGE_LEN = 32;   // length of edge-handle pill along the edge
const EDGE_THICK = 14; // thickness perpendicular to the edge
const MIN_CROP_PX = 60;

export function CropOverlay({
  imageUri,
  imageWidth,
  imageHeight,
  onApply,
  onCancel,
  isApplying = false,
}: Props): React.ReactElement {
  // The crop "stage" = available area for the image preview, measured via
  // onLayout. Defaults to (0, 0) until first measurement.
  const [stage, setStage] = useState({ w: 0, h: 0 });

  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [aspect, setAspect] = useState<AspectRatio>(null);

  // After rotation, the "post-rotate" image dimensions may swap. The user's
  // crop rect operates against these post-rotate dims because that's what
  // they see on screen.
  const rotatedDims = useMemo(() => {
    const swap = rotateDeg === 90 || rotateDeg === 270;
    return {
      w: swap ? imageHeight : imageWidth,
      h: swap ? imageWidth : imageHeight,
    };
  }, [imageWidth, imageHeight, rotateDeg]);

  // Contain-fit math for the image within the stage.
  const fit = useMemo(() => {
    if (stage.w <= 0 || stage.h <= 0) {
      return { drawW: 0, drawH: 0, offsetX: 0, offsetY: 0 };
    }
    const scale = Math.min(
      stage.w / rotatedDims.w,
      stage.h / rotatedDims.h,
    );
    const drawW = rotatedDims.w * scale;
    const drawH = rotatedDims.h * scale;
    return {
      drawW,
      drawH,
      offsetX: (stage.w - drawW) / 2,
      offsetY: (stage.h - drawH) / 2,
    };
  }, [stage, rotatedDims]);

  // Crop rect SharedValues. Stored as display-pixel coords *relative* to
  // the image draw rect (so 0,0 = top-left of image). Initialized to full
  // image when fit changes.
  const cx = useSharedValue(0);
  const cy = useSharedValue(0);
  const cw = useSharedValue(0);
  const ch = useSharedValue(0);

  // Sync crop rect to "full image" whenever fit or aspect changes. Aspect
  // change triggers re-fit so cw/ch always match the locked ratio.
  React.useEffect(() => {
    if (fit.drawW <= 0 || fit.drawH <= 0) return;
    if (aspect == null) {
      cx.value = 0;
      cy.value = 0;
      cw.value = fit.drawW;
      ch.value = fit.drawH;
      return;
    }
    // Fit a centred rect with the requested aspect inside drawW × drawH.
    const containerRatio = fit.drawW / fit.drawH;
    let w: number;
    let h: number;
    if (aspect > containerRatio) {
      w = fit.drawW;
      h = w / aspect;
    } else {
      h = fit.drawH;
      w = h * aspect;
    }
    cw.value = w;
    ch.value = h;
    cx.value = (fit.drawW - w) / 2;
    cy.value = (fit.drawH - h) / 2;
  }, [fit, aspect, cx, cy, cw, ch]);

  // ── Gestures ────────────────────────────────────────────────────────────
  // Pan in the center moves the entire rect (clamped to image bounds).
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startW = useSharedValue(0);
  const startH = useSharedValue(0);

  const panRect = Gesture.Pan()
    .onBegin(() => {
      'worklet';
      startX.value = cx.value;
      startY.value = cy.value;
    })
    .onUpdate((e) => {
      'worklet';
      const maxX = fit.drawW - cw.value;
      const maxY = fit.drawH - ch.value;
      cx.value = Math.max(0, Math.min(maxX, startX.value + e.translationX));
      cy.value = Math.max(0, Math.min(maxY, startY.value + e.translationY));
    });

  // Corner gestures. Each corner anchors the OPPOSITE corner and moves its
  // own. If aspect is locked, dragging one axis derives the other.
  function makeCornerGesture(corner: 'tl' | 'tr' | 'bl' | 'br') {
    return Gesture.Pan()
      .onBegin(() => {
        'worklet';
        startX.value = cx.value;
        startY.value = cy.value;
        startW.value = cw.value;
        startH.value = ch.value;
      })
      .onUpdate((e) => {
        'worklet';
        const ratio = aspect;
        let nx = startX.value;
        let ny = startY.value;
        let nw = startW.value;
        let nh = startH.value;
        const tx = e.translationX;
        const ty = e.translationY;

        if (corner === 'br') {
          nw = Math.max(MIN_CROP_PX, startW.value + tx);
          nh = Math.max(MIN_CROP_PX, startH.value + ty);
          if (ratio != null) {
            // Drive the dimension that moved more, derive the other.
            const wFromW = nw;
            const hFromW = wFromW / ratio;
            const hFromH = nh;
            const wFromH = hFromH * ratio;
            // Pick the smaller of the two interpretations so we don't grow
            // past the image edge.
            if (wFromW <= wFromH) {
              nw = wFromW;
              nh = hFromW;
            } else {
              nw = wFromH;
              nh = hFromH;
            }
          }
          // Clamp to image bottom-right edge.
          nw = Math.min(nw, fit.drawW - nx);
          nh = Math.min(nh, fit.drawH - ny);
          if (ratio != null) {
            // Re-apply ratio after clamp.
            if (nw / ratio < nh) nh = nw / ratio;
            else nw = nh * ratio;
          }
        } else if (corner === 'tl') {
          nx = Math.max(0, Math.min(startX.value + startW.value - MIN_CROP_PX, startX.value + tx));
          ny = Math.max(0, Math.min(startY.value + startH.value - MIN_CROP_PX, startY.value + ty));
          nw = startX.value + startW.value - nx;
          nh = startY.value + startH.value - ny;
          if (ratio != null) {
            const wFromW = nw;
            const hFromW = wFromW / ratio;
            const hFromH = nh;
            const wFromH = hFromH * ratio;
            if (wFromW <= wFromH) {
              nw = wFromW;
              nh = hFromW;
            } else {
              nw = wFromH;
              nh = hFromH;
            }
            nx = startX.value + startW.value - nw;
            ny = startY.value + startH.value - nh;
          }
        } else if (corner === 'tr') {
          ny = Math.max(0, Math.min(startY.value + startH.value - MIN_CROP_PX, startY.value + ty));
          nw = Math.max(MIN_CROP_PX, startW.value + tx);
          nh = startY.value + startH.value - ny;
          if (ratio != null) {
            const wFromW = nw;
            const hFromW = wFromW / ratio;
            const hFromH = nh;
            const wFromH = hFromH * ratio;
            if (wFromW <= wFromH) {
              nw = wFromW;
              nh = hFromW;
            } else {
              nw = wFromH;
              nh = hFromH;
            }
            ny = startY.value + startH.value - nh;
          }
          nw = Math.min(nw, fit.drawW - nx);
        } else {
          // bl
          nx = Math.max(0, Math.min(startX.value + startW.value - MIN_CROP_PX, startX.value + tx));
          nw = startX.value + startW.value - nx;
          nh = Math.max(MIN_CROP_PX, startH.value + ty);
          if (ratio != null) {
            const wFromW = nw;
            const hFromW = wFromW / ratio;
            const hFromH = nh;
            const wFromH = hFromH * ratio;
            if (wFromW <= wFromH) {
              nw = wFromW;
              nh = hFromW;
            } else {
              nw = wFromH;
              nh = hFromH;
            }
            nx = startX.value + startW.value - nw;
          }
          nh = Math.min(nh, fit.drawH - ny);
        }

        cx.value = nx;
        cy.value = ny;
        cw.value = nw;
        ch.value = nh;
      });
  }

  const gTL = useMemo(() => makeCornerGesture('tl'), [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const gTR = useMemo(() => makeCornerGesture('tr'), [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const gBL = useMemo(() => makeCornerGesture('bl'), [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const gBR = useMemo(() => makeCornerGesture('br'), [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps

  // Edge handle gestures — drag a single edge to resize one axis. Aspect
  // lock derives the perpendicular axis from the dragged one and keeps the
  // crop rect centred along the unchanged axis (so the rect feels balanced
  // when dragging a single edge under a locked ratio).
  function makeEdgeGesture(edge: 'top' | 'bottom' | 'left' | 'right') {
    return Gesture.Pan()
      .onBegin(() => {
        'worklet';
        startX.value = cx.value;
        startY.value = cy.value;
        startW.value = cw.value;
        startH.value = ch.value;
      })
      .onUpdate((e) => {
        'worklet';
        const ratio = aspect;
        let nx = startX.value;
        let ny = startY.value;
        let nw = startW.value;
        let nh = startH.value;
        const tx = e.translationX;
        const ty = e.translationY;

        if (edge === 'top') {
          // Move top edge: ny changes, nh inversely. Bottom stays put.
          const bottom = startY.value + startH.value;
          ny = Math.max(0, Math.min(bottom - MIN_CROP_PX, startY.value + ty));
          nh = bottom - ny;
          if (ratio != null) {
            // Derive width centred horizontally on the unchanged centre.
            const centerX = startX.value + startW.value / 2;
            nw = Math.min(nh * ratio, fit.drawW);
            // Clamp centre so the derived width stays inside image.
            const halfW = nw / 2;
            const left = Math.max(0, Math.min(fit.drawW - nw, centerX - halfW));
            nx = left;
            // If clamping shrunk nw, re-derive nh to keep aspect.
            if (nw / ratio !== nh) {
              nh = nw / ratio;
              ny = bottom - nh;
            }
          }
        } else if (edge === 'bottom') {
          nh = Math.max(MIN_CROP_PX, Math.min(fit.drawH - startY.value, startH.value + ty));
          if (ratio != null) {
            const centerX = startX.value + startW.value / 2;
            nw = Math.min(nh * ratio, fit.drawW);
            const halfW = nw / 2;
            nx = Math.max(0, Math.min(fit.drawW - nw, centerX - halfW));
            if (nw / ratio !== nh) {
              nh = nw / ratio;
            }
          }
        } else if (edge === 'left') {
          const right = startX.value + startW.value;
          nx = Math.max(0, Math.min(right - MIN_CROP_PX, startX.value + tx));
          nw = right - nx;
          if (ratio != null) {
            const centerY = startY.value + startH.value / 2;
            nh = Math.min(nw / ratio, fit.drawH);
            const halfH = nh / 2;
            ny = Math.max(0, Math.min(fit.drawH - nh, centerY - halfH));
            if (nh * ratio !== nw) {
              nw = nh * ratio;
              nx = right - nw;
            }
          }
        } else {
          // right
          nw = Math.max(MIN_CROP_PX, Math.min(fit.drawW - startX.value, startW.value + tx));
          if (ratio != null) {
            const centerY = startY.value + startH.value / 2;
            nh = Math.min(nw / ratio, fit.drawH);
            const halfH = nh / 2;
            ny = Math.max(0, Math.min(fit.drawH - nh, centerY - halfH));
            if (nh * ratio !== nw) {
              nw = nh * ratio;
            }
          }
        }

        cx.value = nx;
        cy.value = ny;
        cw.value = nw;
        ch.value = nh;
      });
  }

  const gTop    = useMemo(() => makeEdgeGesture('top'),    [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const gBottom = useMemo(() => makeEdgeGesture('bottom'), [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const gLeft   = useMemo(() => makeEdgeGesture('left'),   [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const gRight  = useMemo(() => makeEdgeGesture('right'),  [aspect, fit]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Visual styles bound to SVs ──────────────────────────────────────────
  const rectStyle = useAnimatedStyle(() => ({
    left: cx.value,
    top: cy.value,
    width: cw.value,
    height: ch.value,
  }));

  // Dim overlay — 4 dark blocks surrounding the crop rect. Together they
  // cover the entire image-holder minus the crop rect. Mounted at the same
  // z-level as the rect (BEFORE rect/handles in JSX) so the rect's border
  // and the corner/edge handles render on top.
  const dimTopStyle = useAnimatedStyle(() => ({
    left: 0,
    top: 0,
    width: fit.drawW,
    height: cy.value,
  }));
  const dimBottomStyle = useAnimatedStyle(() => ({
    left: 0,
    top: cy.value + ch.value,
    width: fit.drawW,
    height: Math.max(0, fit.drawH - cy.value - ch.value),
  }));
  const dimLeftStyle = useAnimatedStyle(() => ({
    left: 0,
    top: cy.value,
    width: cx.value,
    height: ch.value,
  }));
  const dimRightStyle = useAnimatedStyle(() => ({
    left: cx.value + cw.value,
    top: cy.value,
    width: Math.max(0, fit.drawW - cx.value - cw.value),
    height: ch.value,
  }));

  const handleStyleTL = useAnimatedStyle(() => ({
    left: cx.value - HANDLE_SIZE / 2,
    top: cy.value - HANDLE_SIZE / 2,
  }));
  const handleStyleTR = useAnimatedStyle(() => ({
    left: cx.value + cw.value - HANDLE_SIZE / 2,
    top: cy.value - HANDLE_SIZE / 2,
  }));
  const handleStyleBL = useAnimatedStyle(() => ({
    left: cx.value - HANDLE_SIZE / 2,
    top: cy.value + ch.value - HANDLE_SIZE / 2,
  }));
  const handleStyleBR = useAnimatedStyle(() => ({
    left: cx.value + cw.value - HANDLE_SIZE / 2,
    top: cy.value + ch.value - HANDLE_SIZE / 2,
  }));

  // Edge handles — pill-shaped, centred on each edge. Width/height swap by
  // orientation: horizontal pill for top/bottom, vertical pill for L/R.
  const edgeStyleTop = useAnimatedStyle(() => ({
    left: cx.value + cw.value / 2 - EDGE_LEN / 2,
    top: cy.value - EDGE_THICK / 2,
  }));
  const edgeStyleBottom = useAnimatedStyle(() => ({
    left: cx.value + cw.value / 2 - EDGE_LEN / 2,
    top: cy.value + ch.value - EDGE_THICK / 2,
  }));
  const edgeStyleLeft = useAnimatedStyle(() => ({
    left: cx.value - EDGE_THICK / 2,
    top: cy.value + ch.value / 2 - EDGE_LEN / 2,
  }));
  const edgeStyleRight = useAnimatedStyle(() => ({
    left: cx.value + cw.value - EDGE_THICK / 2,
    top: cy.value + ch.value / 2 - EDGE_LEN / 2,
  }));

  // ── Actions ─────────────────────────────────────────────────────────────
  const handleRotate = useCallback(() => {
    tapLight();
    setRotateDeg((d) => (((d + 90) % 360) as 0 | 90 | 180 | 270));
  }, []);
  const handleRotate180 = useCallback(() => {
    tapLight();
    setRotateDeg((d) => (((d + 180) % 360) as 0 | 90 | 180 | 270));
  }, []);
  const handleFlipH = useCallback(() => {
    tapLight();
    setFlipH((v) => !v);
  }, []);
  const handleFlipV = useCallback(() => {
    tapLight();
    setFlipV((v) => !v);
  }, []);
  const handleReset = useCallback(() => {
    tapLight();
    setRotateDeg(0);
    setFlipH(false);
    setFlipV(false);
    setAspect(null);
  }, []);
  const handlePickAspect = useCallback((r: AspectRatio) => {
    hapticSelection();
    setAspect(r);
  }, []);

  const dispatchApply = useCallback(() => {
    if (fit.drawW <= 0 || fit.drawH <= 0) {
      onCancel();
      return;
    }
    const cropNorm = {
      originX: cx.value / fit.drawW,
      originY: cy.value / fit.drawH,
      width:   cw.value / fit.drawW,
      height:  ch.value / fit.drawH,
    };
    // No-op identity crop = full rect → skip crop, only pass rotate/flip if set.
    const isFullRect =
      cropNorm.originX <= 0.001 &&
      cropNorm.originY <= 0.001 &&
      cropNorm.width >= 0.999 &&
      cropNorm.height >= 0.999;
    const ops: TransformOps = {
      crop: isFullRect ? undefined : cropNorm,
      rotateDeg,
      flipHorizontal: flipH,
      flipVertical: flipV,
    };
    onApply(ops);
  }, [cx, cy, cw, ch, fit.drawW, fit.drawH, rotateDeg, flipH, flipV, onApply, onCancel]);

  const handleApply = useCallback(() => {
    tapLight();
    dispatchApply();
  }, [dispatchApply]);

  const handleStageLayout = useCallback((e: LayoutChangeEvent) => {
    setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  }, []);

  // CSS transforms for the image preview — flips + rotate baked visually so
  // user previews exactly what the output will be. Order matches crop-service:
  // flips first (commutative), then rotate.
  const imageTransform = useMemo(
    () =>
      [
        ...(flipH ? [{ scaleX: -1 as number }] : []),
        ...(flipV ? [{ scaleY: -1 as number }] : []),
        ...(rotateDeg !== 0 ? [{ rotate: `${rotateDeg}deg` }] : []),
      ] as { scaleX?: number; scaleY?: number; rotate?: string }[],
    [flipH, flipV, rotateDeg],
  );

  return (
    <View style={styles.root}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onCancel} hitSlop={12} disabled={isApplying}>
          <Text style={[styles.topBtn, isApplying && styles.disabled]}>Cancel</Text>
        </TouchableOpacity>
        <Text style={styles.topTitle}>CROP</Text>
        <TouchableOpacity onPress={handleApply} hitSlop={12} disabled={isApplying}>
          {isApplying ? (
            <ActivityIndicator color={COLORS.accent} />
          ) : (
            <Text style={[styles.topBtn, styles.topBtnDone]}>Done</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Preview stage */}
      <View style={styles.stage} onLayout={handleStageLayout}>
        {/* Image — rendered at the unrotated bounding box, then transformed */}
        <View
          style={[
            styles.imageHolder,
            {
              left: fit.offsetX,
              top: fit.offsetY,
              width: fit.drawW,
              height: fit.drawH,
            },
          ]}
        >
          <Image
            source={{ uri: imageUri }}
            style={[
              styles.image,
              { transform: imageTransform as never },
            ]}
            resizeMode="contain"
          />
          {/* Dim overlay — 4 dark blocks surrounding the crop rect. Driven
              by SharedValues so they track corner/edge drags on the UI
              thread without React reconciliation. pointerEvents="none" so
              touches pass through to the GestureDetectors below. */}
          <Animated.View style={[styles.dim, dimTopStyle]} pointerEvents="none" />
          <Animated.View style={[styles.dim, dimBottomStyle]} pointerEvents="none" />
          <Animated.View style={[styles.dim, dimLeftStyle]} pointerEvents="none" />
          <Animated.View style={[styles.dim, dimRightStyle]} pointerEvents="none" />

          {/* Crop rect — center pan + visible border + rule-of-thirds */}
          <GestureDetector gesture={panRect}>
            <Animated.View style={[styles.cropRect, rectStyle]}>
              {/* Rule of thirds */}
              <View style={[styles.thirdLineV, { left: '33.33%' }]} />
              <View style={[styles.thirdLineV, { left: '66.66%' }]} />
              <View style={[styles.thirdLineH, { top: '33.33%' }]} />
              <View style={[styles.thirdLineH, { top: '66.66%' }]} />
            </Animated.View>
          </GestureDetector>

          {/* Edge handles (Lightroom-style) — drag a single edge to resize
              one axis. Rendered BEFORE corner handles so corners sit on top
              if their hit-zones overlap. Aspect-locked drags derive the
              perpendicular axis centred on the unchanged dimension. */}
          <GestureDetector gesture={gTop}>
            <Animated.View style={[styles.edgeHorizontal, edgeStyleTop]} />
          </GestureDetector>
          <GestureDetector gesture={gBottom}>
            <Animated.View style={[styles.edgeHorizontal, edgeStyleBottom]} />
          </GestureDetector>
          <GestureDetector gesture={gLeft}>
            <Animated.View style={[styles.edgeVertical, edgeStyleLeft]} />
          </GestureDetector>
          <GestureDetector gesture={gRight}>
            <Animated.View style={[styles.edgeVertical, edgeStyleRight]} />
          </GestureDetector>

          {/* Corner handles. Rendered AFTER the rect so they sit on top
              and capture pan gestures separately. */}
          <GestureDetector gesture={gTL}>
            <Animated.View style={[styles.handle, handleStyleTL]} />
          </GestureDetector>
          <GestureDetector gesture={gTR}>
            <Animated.View style={[styles.handle, handleStyleTR]} />
          </GestureDetector>
          <GestureDetector gesture={gBL}>
            <Animated.View style={[styles.handle, handleStyleBL]} />
          </GestureDetector>
          <GestureDetector gesture={gBR}>
            <Animated.View style={[styles.handle, handleStyleBR]} />
          </GestureDetector>
        </View>
      </View>

      {/* Aspect chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aspectRow}
      >
        {ASPECT_RATIOS.map((r) => {
          const isActive = aspect === r.value;
          return (
            <TouchableOpacity
              key={r.label}
              onPress={() => handlePickAspect(r.value)}
              style={[styles.aspectChip, isActive && styles.aspectChipActive]}
              accessibilityRole="button"
              accessibilityLabel={`${r.label} aspect`}
              accessibilityState={{ selected: isActive }}
            >
              <Text
                style={[
                  styles.aspectLabel,
                  isActive && styles.aspectLabelActive,
                ]}
              >
                {r.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Action row — 5 buttons spaced evenly */}
      <View style={styles.actionRow}>
        <TouchableOpacity
          onPress={handleRotate}
          style={styles.actionBtn}
          accessibilityRole="button"
          accessibilityLabel="Rotate 90 degrees clockwise"
        >
          <Text style={styles.actionGlyph}>↻</Text>
          <Text style={styles.actionLabel}>Rotate</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleRotate180}
          style={styles.actionBtn}
          accessibilityRole="button"
          accessibilityLabel="Rotate 180 degrees"
        >
          <Text style={styles.actionGlyph}>⤺</Text>
          <Text style={styles.actionLabel}>180°</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleFlipH}
          style={[styles.actionBtn, flipH && styles.actionBtnActive]}
          accessibilityRole="button"
          accessibilityLabel="Flip horizontal"
          accessibilityState={{ selected: flipH }}
        >
          <Text style={styles.actionGlyph}>⇆</Text>
          <Text style={styles.actionLabel}>Flip H</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleFlipV}
          style={[styles.actionBtn, flipV && styles.actionBtnActive]}
          accessibilityRole="button"
          accessibilityLabel="Flip vertical"
          accessibilityState={{ selected: flipV }}
        >
          <Text style={styles.actionGlyph}>⇅</Text>
          <Text style={styles.actionLabel}>Flip V</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleReset}
          style={styles.actionBtn}
          accessibilityRole="button"
          accessibilityLabel="Reset crop"
        >
          <Text style={styles.actionGlyph}>↺</Text>
          <Text style={styles.actionLabel}>Reset</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  topBtn: {
    color: COLORS.textSecondary,
    fontSize: 15,
    letterSpacing: 0.5,
  },
  topBtnDone: {
    color: COLORS.accent,
    fontWeight: '600',
  },
  topTitle: {
    color: COLORS.textPrimary,
    fontSize: 13,
    letterSpacing: 2,
    fontWeight: '600',
  },
  disabled: { opacity: 0.4 },
  stage: {
    flex: 1,
    backgroundColor: '#0A0A0A',
    overflow: 'hidden',
  },
  imageHolder: {
    position: 'absolute',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  dim: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  cropRect: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: COLORS.accent,
    backgroundColor: 'transparent',
  },
  thirdLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  thirdLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  handle: {
    position: 'absolute',
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    borderRadius: HANDLE_SIZE / 2,
    backgroundColor: COLORS.accent,
    borderWidth: 2,
    borderColor: COLORS.background,
  },
  edgeHorizontal: {
    position: 'absolute',
    width: EDGE_LEN,
    height: EDGE_THICK,
    borderRadius: EDGE_THICK / 2,
    backgroundColor: COLORS.accent,
    borderWidth: 1.5,
    borderColor: COLORS.background,
  },
  edgeVertical: {
    position: 'absolute',
    width: EDGE_THICK,
    height: EDGE_LEN,
    borderRadius: EDGE_THICK / 2,
    backgroundColor: COLORS.accent,
    borderWidth: 1.5,
    borderColor: COLORS.background,
  },
  aspectRow: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    alignItems: 'center',
  },
  aspectChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: COLORS.surface,
  },
  aspectChipActive: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.accent,
  },
  aspectLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
  },
  aspectLabelActive: {
    color: COLORS.accent,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.md,
  },
  actionBtnActive: {
    backgroundColor: 'rgba(201,169,110,0.12)',
  },
  actionGlyph: {
    color: COLORS.accent,
    fontSize: 22,
    fontWeight: '300',
  },
  actionLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
});
