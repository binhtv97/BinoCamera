// ─── collage-screen ─────────────────────────────────────────────────────────
// v1.4 — multi-image canvas composer. Pick N photos → arrange them on a
// square canvas with drag / pinch / rotate gestures → apply a global film
// preset → export the composed JPEG.
//
// Architecture:
//   • Each layer is rendered as a plain RN <Animated.View> driven by
//     SharedValues (translateX/Y, scale, rotate). 60fps gestures live on the
//     UI thread via Reanimated worklets.
//   • Tap a layer → it becomes "selected" → chrome (border + delete button)
//     appears. Tap empty canvas to deselect.
//   • Global film preset is picked from the bottom strip and APPLIED AT
//     EXPORT TIME by the offscreen Skia compositor in `collage-export.ts`.
//     This keeps the live-edit path simple (no per-frame Skia) and matches
//     the user's choice of "global filter for the whole canvas".

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Dimensions,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRoute, RouteProp, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { RootStackParamList, FilmPreset, CanvasAspect } from '../types';
import { usePresets } from '../hooks/use-presets';
import { useCollageLayers, type CollageLayer } from '../hooks/useCollageLayers';
import { exportCollage } from '../services/collage-export';
import { shareImage } from '../services/share-service';
import { TextInputDialog, type TextLayerPayload } from '../components/collage/text-input-dialog';
import { StickerPicker } from '../components/collage/sticker-picker';
import {
  tapLight,
  tapMedium,
  notifySuccess,
  selection as hapticSelection,
} from '../services/haptics';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

// Available vertical real estate for the canvas — full screen minus top bar
// (48), aspect picker (44), preset strip (~110), and bottom-screen safe area
// margin. Tweak if chrome dimensions change.
const CANVAS_MAX_W = SCREEN_W - SPACING.md * 2;
const CANVAS_MAX_H = SCREEN_H - 280;

/**
 * Compute canvas pixel dimensions from the chosen aspect ratio. We fit the
 * canvas inside CANVAS_MAX_W × CANVAS_MAX_H while preserving the ratio so
 * the user always sees the full canvas without scrolling.
 */
function dimsForAspect(aspect: CanvasAspect): { w: number; h: number } {
  // aspectRatio = width / height
  const ratio = (() => {
    switch (aspect) {
      case '1:1':  return 1;
      case '4:5':  return 4 / 5;
      case '3:4':  return 3 / 4;
      case '16:9': return 16 / 9;
      case '9:16': return 9 / 16;
    }
  })();
  // Constrain by both width and height — whichever is the binding axis.
  const widthIfHFull  = CANVAS_MAX_H * ratio;
  const heightIfWFull = CANVAS_MAX_W / ratio;
  if (widthIfHFull <= CANVAS_MAX_W) {
    return { w: widthIfHFull, h: CANVAS_MAX_H };
  }
  return { w: CANVAS_MAX_W, h: heightIfWFull };
}

const ASPECT_OPTIONS: ReadonlyArray<{ value: CanvasAspect; label: string }> = [
  { value: '1:1',  label: '1:1'   },
  { value: '4:5',  label: '4:5'   },
  { value: '3:4',  label: '3:4'   },
  { value: '16:9', label: '16:9'  },
  { value: '9:16', label: 'Story' },
];

// Background color swatches — chosen to harmonise with the dark film theme.
const BG_SWATCHES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '#0A0A0A', label: 'Black'   },
  { value: '#FFFFFF', label: 'White'   },
  { value: '#C9A96E', label: 'Amber'   },
  { value: '#3D3D3D', label: 'Dark'    },
  { value: '#8A8582', label: 'Grey'    },
  { value: '#F0EDE8', label: 'Cream'   },
];

// Template grid layouts — each template returns its cell rects given the
// canvas dimensions. Cells are { x, y, w, h } in canvas-pixel coords with a
// small gutter between them for a clean grid look.
const TEMPLATE_GUTTER = 6;
interface TemplateDef {
  id: string;
  label: string;
  cols: number;
  rows: number;
}
const TEMPLATES: ReadonlyArray<TemplateDef> = [
  { id: '2x1', label: '2×1', cols: 2, rows: 1 },
  { id: '1x2', label: '1×2', cols: 1, rows: 2 },
  { id: '2x2', label: '2×2', cols: 2, rows: 2 },
  { id: '3x1', label: '3×1', cols: 3, rows: 1 },
  { id: '1x3', label: '1×3', cols: 1, rows: 3 },
  { id: '3x3', label: '3×3', cols: 3, rows: 3 },
];

function cellsForTemplate(
  tpl: TemplateDef,
  canvasW: number,
  canvasH: number,
): Array<{ x: number; y: number; w: number; h: number }> {
  const cellW = (canvasW - TEMPLATE_GUTTER * (tpl.cols + 1)) / tpl.cols;
  const cellH = (canvasH - TEMPLATE_GUTTER * (tpl.rows + 1)) / tpl.rows;
  const out: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (let r = 0; r < tpl.rows; r++) {
    for (let c = 0; c < tpl.cols; c++) {
      out.push({
        x: TEMPLATE_GUTTER + c * (cellW + TEMPLATE_GUTTER),
        y: TEMPLATE_GUTTER + r * (cellH + TEMPLATE_GUTTER),
        w: cellW,
        h: cellH,
      });
    }
  }
  return out;
}

type CollageRouteProp = RouteProp<RootStackParamList, 'Collage'>;

export function CollageScreen(): React.ReactElement {
  const route = useRoute<CollageRouteProp>();
  const navigation = useNavigation();
  const { imageUris } = route.params;

  const { presets } = usePresets();

  // Canvas aspect — drives canvas dims. Defaults to 1:1 (most universal).
  // When the user changes aspect, useCollageLayers' canvas-watch effect
  // proportionally re-positions all existing layers so their relative
  // placement is preserved.
  const [canvasAspect, setCanvasAspect] = useState<CanvasAspect>('1:1');
  const canvasDims = useMemo(() => dimsForAspect(canvasAspect), [canvasAspect]);

  const {
    layers,
    setInitialLayers,
    addTextLayer,
    updateTextLayer,
    removeLayer,
    bringToFront,
    sendToBack,
    layoutToCells,
  } = useCollageLayers({ canvasSize: canvasDims });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  // Background color picker — 6 preset swatches. Default matches the dark
  // film-aesthetic theme; user can flip to white/grey/etc. for a different mood.
  const [backgroundColor, setBackgroundColor] = useState<string>('#0A0A0A');
  // Bottom panel tab — Layout (templates) / Background (color swatches) /
  // Filter (existing preset strip). Defaults to Filter since most users will
  // grab a film look first; templates are a one-tap arrange tool.
  type BottomTab = 'templates' | 'background' | 'filter';
  const [bottomTab, setBottomTab] = useState<BottomTab>('filter');

  // Text + sticker dialog state. textDialogTarget = 'new' means add a fresh
  // text layer; an id means edit-in-place that layer.
  const [textDialog, setTextDialog] = useState<
    { mode: 'closed' }
    | { mode: 'new' }
    | { mode: 'edit'; layerId: string }
  >({ mode: 'closed' });
  const [stickerOpen, setStickerOpen] = useState(false);

  // Initialise layers once on mount.
  useEffect(() => {
    setInitialLayers(imageUris).catch((e) => {
      // eslint-disable-next-line no-console
      console.warn('[CollageScreen] init layers failed:', e);
    });
    // We intentionally run this effect only on mount with the original
    // route uris. Re-runs would wipe the user's in-progress arrangement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build the layer chrome (border + delete button) for the selected layer.
  const selectedLayer = useMemo(
    () => layers.find((l) => l.data.id === selectedId) ?? null,
    [layers, selectedId],
  );

  const activePreset: FilmPreset | null = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? null,
    [presets, activePresetId],
  );

  // ── Handlers ────────────────────────────────────────────────────────────

  const handleSelectLayer = useCallback(
    (layerId: string) => {
      if (selectedId === layerId) return;
      hapticSelection();
      setSelectedId(layerId);
      // Bring tapped layer to front so a later gesture isn't blocked by an
      // overlapping layer above it.
      bringToFront(layerId);
    },
    [selectedId, bringToFront],
  );

  const handleDeselect = useCallback(() => {
    if (selectedId != null) {
      tapLight();
      setSelectedId(null);
    }
  }, [selectedId]);

  const handlePickAspect = useCallback((a: CanvasAspect) => {
    hapticSelection();
    setCanvasAspect(a);
  }, []);

  const handlePickBg = useCallback((c: string) => {
    hapticSelection();
    setBackgroundColor(c);
  }, []);

  const handleSendToBack = useCallback(() => {
    if (selectedId == null) return;
    tapLight();
    sendToBack(selectedId);
  }, [selectedId, sendToBack]);

  const handleBringToFront = useCallback(() => {
    if (selectedId == null) return;
    tapLight();
    bringToFront(selectedId);
  }, [selectedId, bringToFront]);

  const handleApplyTemplate = useCallback(
    (tpl: TemplateDef) => {
      tapMedium();
      const cells = cellsForTemplate(tpl, canvasDims.w, canvasDims.h);
      layoutToCells(cells);
    },
    [canvasDims.w, canvasDims.h, layoutToCells],
  );

  const handleOpenAddText = useCallback(() => {
    tapLight();
    setTextDialog({ mode: 'new' });
  }, []);
  const handleOpenStickers = useCallback(() => {
    tapLight();
    setStickerOpen(true);
  }, []);
  const handleCloseText = useCallback(() => setTextDialog({ mode: 'closed' }), []);
  const handleCloseStickers = useCallback(() => setStickerOpen(false), []);

  const handleSubmitText = useCallback(
    (payload: TextLayerPayload) => {
      if (textDialog.mode === 'edit') {
        updateTextLayer(textDialog.layerId, payload);
      } else {
        addTextLayer({
          ...payload,
          variant: 'plain',
        });
      }
      setTextDialog({ mode: 'closed' });
    },
    [textDialog, updateTextLayer, addTextLayer],
  );

  const handlePickSticker = useCallback(
    (emoji: string) => {
      addTextLayer({
        text: emoji,
        color: '#FFFFFF', // emoji is its own color, but pass white as fallback for non-color glyphs
        fontSize: 72,
        align: 'center',
        variant: 'sticker',
      });
      setStickerOpen(false);
    },
    [addTextLayer],
  );

  // Pre-fill the text dialog when editing an existing text layer.
  const editTarget = useMemo(() => {
    if (textDialog.mode !== 'edit') return null;
    const target = layers.find((l) => l.data.id === textDialog.layerId);
    if (target == null || target.data.kind !== 'text') return null;
    return {
      text: target.data.text,
      color: target.data.color,
      fontSize: target.data.fontSize,
      align: target.data.align,
    };
  }, [textDialog, layers]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedId == null) return;
    tapMedium();
    removeLayer(selectedId);
    setSelectedId(null);
  }, [selectedId, removeLayer]);

  const handlePickPreset = useCallback((preset: FilmPreset | null) => {
    hapticSelection();
    setActivePresetId(preset?.id ?? null);
  }, []);

  const handleClose = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  // ── Export ──────────────────────────────────────────────────────────────

  const composeExport = useCallback(
    async (afterSave?: (uri: string) => Promise<void> | void) => {
      if (layers.length === 0) {
        Alert.alert('Nothing to export', 'Add at least one image first.');
        return;
      }
      setIsExporting(true);
      try {
        // Snapshot layer transforms from SharedValues (worklet-safe read).
        // Discriminated union carried through to exportCollage so the
        // service can pick the right renderer (Image vs Text).
        const snapshot = layers.map((l) => {
          const common = {
            id: l.data.id,
            zIndex: l.data.zIndex,
            width: l.data.width,
            height: l.data.height,
            x: l.x.value,
            y: l.y.value,
            scale: l.scale.value,
            rotation: l.rotation.value,
          };
          if (l.data.kind === 'image') {
            return { ...common, kind: 'image' as const, uri: l.data.uri };
          }
          return {
            ...common,
            kind: 'text' as const,
            text: l.data.text,
            color: l.data.color,
            fontSize: l.data.fontSize,
            align: l.data.align,
          };
        });
        const savedUri = await exportCollage({
          canvasWidth: canvasDims.w,
          canvasHeight: canvasDims.h,
          backgroundColor,
          layers: snapshot,
          adjustments: activePreset?.adjustments ?? null,
        });
        notifySuccess();
        if (afterSave) await afterSave(savedUri);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[CollageScreen] export failed:', e);
        Alert.alert('Export failed', e instanceof Error ? e.message : 'Unknown error.');
      } finally {
        setIsExporting(false);
      }
    },
    [layers, activePreset, canvasDims.w, canvasDims.h, backgroundColor],
  );

  const handleSave = useCallback(() => composeExport(), [composeExport]);
  const handleShare = useCallback(
    () => composeExport(async (uri) => { await shareImage(uri); }),
    [composeExport],
  );

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={handleClose} hitSlop={12}>
          <Text style={styles.topBtn}>Cancel</Text>
        </TouchableOpacity>
        <View style={styles.topCenter}>
          <TouchableOpacity
            onPress={handleOpenAddText}
            hitSlop={12}
            style={styles.addBtn}
            accessibilityLabel="Add text"
          >
            <Text style={styles.addBtnText}>T</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleOpenStickers}
            hitSlop={12}
            style={styles.addBtn}
            accessibilityLabel="Add sticker"
          >
            <Text style={styles.addBtnText}>✨</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.topRight}>
          <TouchableOpacity
            onPress={handleShare}
            disabled={isExporting || layers.length === 0}
            hitSlop={12}
            style={styles.shareBtn}
          >
            <Text style={[styles.topBtn, (isExporting || layers.length === 0) && styles.disabled]}>↗</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleSave}
            disabled={isExporting || layers.length === 0}
            hitSlop={12}
          >
            <Text style={[styles.topBtn, styles.topBtnDone, (isExporting || layers.length === 0) && styles.disabled]}>
              {isExporting ? '...' : 'Save'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Aspect ratio chips — canvas-shape toggle. Aspect change re-fits
          layer positions via useCollageLayers' canvas-watch effect. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.aspectStrip}
        contentContainerStyle={styles.aspectStripContent}
      >
        {ASPECT_OPTIONS.map((opt) => {
          const isActive = canvasAspect === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              onPress={() => handlePickAspect(opt.value)}
              style={[styles.aspectChip, isActive && styles.aspectChipActive]}
              accessibilityRole="button"
              accessibilityLabel={`${opt.label} aspect ratio`}
              accessibilityState={{ selected: isActive }}
            >
              <Text style={[styles.aspectLabel, isActive && styles.aspectLabelActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Canvas — sized by aspect, centred. Tap empty area to deselect. */}
      <View style={styles.stage}>
        <TouchableOpacity
          style={[
            styles.canvas,
            { width: canvasDims.w, height: canvasDims.h, backgroundColor },
          ]}
          activeOpacity={1}
          onPress={handleDeselect}
        >
          {/* Layers — sorted by zIndex (lowest first → drawn first). */}
          {layers.map((l) => (
            <LayerView
              key={l.data.id}
              layer={l}
              isSelected={l.data.id === selectedId}
              onSelect={() => handleSelectLayer(l.data.id)}
            />
          ))}
          {/* Selected chrome — delete button anchored to layer corner.
              Implemented as a separate Animated.View bound to the same SVs
              so it follows the layer through drag/pinch. */}
          {selectedLayer && (
            <SelectedLayerChrome
              layer={selectedLayer}
              onDelete={handleDeleteSelected}
              onSendToBack={handleSendToBack}
              onBringToFront={handleBringToFront}
              onEdit={
                selectedLayer.data.kind === 'text' && selectedLayer.data.variant === 'plain'
                  ? () => setTextDialog({ mode: 'edit', layerId: selectedLayer.data.id })
                  : undefined
              }
            />
          )}
        </TouchableOpacity>
      </View>

      {/* Tabbed bottom panel — single tool surface for templates / background
          color / film preset. Keeps the chrome flat and consistent with the
          rest of the editor. */}
      <View style={styles.tabBar}>
        <TabButton
          label="Layout"
          isActive={bottomTab === 'templates'}
          onPress={() => setBottomTab('templates')}
        />
        <TabButton
          label="Background"
          isActive={bottomTab === 'background'}
          onPress={() => setBottomTab('background')}
        />
        <TabButton
          label="Filter"
          isActive={bottomTab === 'filter'}
          onPress={() => setBottomTab('filter')}
        />
      </View>

      {bottomTab === 'templates' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabContent}
        >
          {TEMPLATES.map((tpl) => (
            <TouchableOpacity
              key={tpl.id}
              onPress={() => handleApplyTemplate(tpl)}
              style={styles.templateChip}
              accessibilityRole="button"
              accessibilityLabel={`Apply ${tpl.label} grid`}
            >
              <TemplateThumbnail cols={tpl.cols} rows={tpl.rows} />
              <Text style={styles.templateLabel}>{tpl.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {bottomTab === 'background' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabContent}
        >
          {BG_SWATCHES.map((sw) => {
            const isActive = backgroundColor === sw.value;
            return (
              <TouchableOpacity
                key={sw.value}
                onPress={() => handlePickBg(sw.value)}
                style={styles.bgChip}
                accessibilityRole="button"
                accessibilityLabel={`${sw.label} background`}
                accessibilityState={{ selected: isActive }}
              >
                <View
                  style={[
                    styles.bgSwatch,
                    { backgroundColor: sw.value },
                    isActive && styles.bgSwatchActive,
                  ]}
                />
                <Text style={[styles.bgLabel, isActive && styles.bgLabelActive]}>
                  {sw.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {bottomTab === 'filter' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabContent}
        >
          <PresetChip
            label="None"
            isActive={activePresetId == null}
            onPress={() => handlePickPreset(null)}
            thumbnailColor={COLORS.surface}
          />
          {presets.slice(0, 12).map((p) => (
            <PresetChip
              key={p.id}
              label={p.name}
              isActive={p.id === activePresetId}
              onPress={() => handlePickPreset(p)}
              thumbnailColor={p.thumbnail ?? COLORS.accent}
            />
          ))}
        </ScrollView>
      )}

      <TextInputDialog
        visible={textDialog.mode !== 'closed'}
        initial={editTarget}
        onCancel={handleCloseText}
        onSubmit={handleSubmitText}
      />
      <StickerPicker
        visible={stickerOpen}
        onCancel={handleCloseStickers}
        onPick={handlePickSticker}
      />
    </SafeAreaView>
  );
}

// ─── LayerView ─────────────────────────────────────────────────────────────
// Single image layer + composed gesture (pan + pinch + rotation). Reads
// transform from SharedValues; gestures mutate them on the UI thread.

interface LayerViewProps {
  layer: CollageLayer;
  isSelected: boolean;
  onSelect: () => void;
}

function LayerView({ layer, isSelected, onSelect }: LayerViewProps): React.ReactElement {
  const { x, y, scale, rotation, data } = layer;
  const baseX = useSharedValue(0);
  const baseY = useSharedValue(0);
  const baseScale = useSharedValue(1);
  const baseRotation = useSharedValue(0);

  // Stable JS-thread callback bridge — onSelect identity changes per render
  // (parent passes inline arrow), but the underlying behaviour is stable.
  // Bouncing through a ref means our gesture worklet's runOnJS target
  // doesn't churn between renders.
  const onSelectRef = React.useRef(onSelect);
  onSelectRef.current = onSelect;
  const dispatchSelect = useCallback(() => onSelectRef.current(), []);

  // Tap → select layer (worklet → runOnJS bridge to React state).
  const tap = useMemo(
    () =>
      Gesture.Tap()
        .maxDuration(280)
        .onEnd(() => {
          'worklet';
          runOnJS(dispatchSelect)();
        }),
    [dispatchSelect],
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(2)
        .onBegin(() => {
          'worklet';
          baseX.value = x.value;
          baseY.value = y.value;
        })
        .onUpdate((e) => {
          'worklet';
          x.value = baseX.value + e.translationX;
          y.value = baseY.value + e.translationY;
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onBegin(() => {
          'worklet';
          baseScale.value = scale.value;
        })
        .onUpdate((e) => {
          'worklet';
          // Clamp scale to a sensible range — too small = invisible,
          // too big = blurry / off-canvas.
          const next = baseScale.value * e.scale;
          scale.value = Math.max(0.05, Math.min(8, next));
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const rotate = useMemo(
    () =>
      Gesture.Rotation()
        .onBegin(() => {
          'worklet';
          baseRotation.value = rotation.value;
        })
        .onUpdate((e) => {
          'worklet';
          rotation.value = baseRotation.value + e.rotation;
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const composed = useMemo(
    () => Gesture.Simultaneous(pan, Gesture.Simultaneous(pinch, rotate), tap),
    [pan, pinch, rotate, tap],
  );

  // Visual style — center anchor approach. We render an Animated.View
  // sized to the source dims (in canvas-pixel units before per-layer scale),
  // then transform translate to the layer's (x, y) center and apply
  // scale + rotation. Subtracting half size from translate keeps the
  // anchor at the rect centre. Works identically for image and text layers
  // because both kinds carry width/height on the base shape.
  const baseW = data.width;
  const baseH = data.height;

  const aStyle = useAnimatedStyle(() => ({
    left: x.value - baseW / 2,
    top: y.value - baseH / 2,
    width: baseW,
    height: baseH,
    transform: [
      { scale: scale.value },
      { rotate: `${rotation.value}rad` },
    ],
  }));

  return (
    <GestureDetector gesture={composed}>
      <Animated.View
        style={[
          styles.layer,
          aStyle,
          isSelected && styles.layerSelected,
        ]}
      >
        {data.kind === 'image' ? (
          <Image
            source={{ uri: data.uri }}
            style={styles.layerImage}
            resizeMode="cover"
          />
        ) : (
          <Text
            style={[
              styles.layerText,
              {
                color: data.color,
                fontSize: data.fontSize,
                textAlign: data.align,
              },
            ]}
            numberOfLines={1}
          >
            {data.text}
          </Text>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

// ─── SelectedLayerChrome ───────────────────────────────────────────────────
// Delete button anchored to the selected layer. Follows the layer through
// gesture mutations by reading the same SharedValues.

function SelectedLayerChrome({
  layer,
  onDelete,
  onSendToBack,
  onBringToFront,
  onEdit,
}: {
  layer: CollageLayer;
  onDelete: () => void;
  onSendToBack: () => void;
  onBringToFront: () => void;
  /** Optional edit handler — only provided for typed-text layers (not stickers,
   *  which are not re-editable since they're single-char emoji). */
  onEdit?: () => void;
}): React.ReactElement {
  const { x, y, scale, rotation, data } = layer;
  const baseW = data.width;
  const baseH = data.height;

  // Delete button — top-right corner. Reorder buttons — top-left corner.
  // We track the layer's screen-space corners via the scaled half-dimensions.
  // Rotation is NOT applied to the button positions (would make them spin
  // out of reach); only the layer rotates.
  //
  // Wrap width depends on whether edit button is present (32pt for delete
  // alone, 68pt for edit + delete). We pin the wrap's right edge ~16pt past
  // the layer's right edge so buttons hang slightly outside.
  const wrapWidth = onEdit != null ? 68 : 32;
  const deleteStyle = useAnimatedStyle(() => {
    const halfW = (baseW * scale.value) / 2;
    const halfH = (baseH * scale.value) / 2;
    return {
      left: x.value + halfW + 16 - wrapWidth,
      top: y.value - halfH - 16,
    };
  });
  const reorderStyle = useAnimatedStyle(() => {
    const halfW = (baseW * scale.value) / 2;
    const halfH = (baseH * scale.value) / 2;
    return {
      left: x.value - halfW - 16,
      top: y.value - halfH - 16,
    };
  });

  return (
    <>
      <Animated.View style={[styles.deleteBtnWrap, deleteStyle]} pointerEvents="box-none">
        {onEdit != null && (
          <TouchableOpacity
            onPress={onEdit}
            style={styles.editBtn}
            accessibilityRole="button"
            accessibilityLabel="Edit text"
          >
            <Text style={styles.editBtnText}>✎</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={onDelete}
          style={styles.deleteBtn}
          accessibilityRole="button"
          accessibilityLabel="Delete layer"
        >
          <Text style={styles.deleteBtnText}>×</Text>
        </TouchableOpacity>
      </Animated.View>
      <Animated.View style={[styles.reorderBtnWrap, reorderStyle]} pointerEvents="box-none">
        <TouchableOpacity
          onPress={onSendToBack}
          style={styles.reorderBtn}
          accessibilityRole="button"
          accessibilityLabel="Send layer to back"
        >
          <Text style={styles.reorderBtnText}>⤓</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onBringToFront}
          style={styles.reorderBtn}
          accessibilityRole="button"
          accessibilityLabel="Bring layer to front"
        >
          <Text style={styles.reorderBtnText}>⤒</Text>
        </TouchableOpacity>
      </Animated.View>
    </>
  );
}

// ─── TabButton ────────────────────────────────────────────────────────────

function TabButton({
  label,
  isActive,
  onPress,
}: {
  label: string;
  isActive: boolean;
  onPress: () => void;
}): React.ReactElement {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.tabBtn, isActive && styles.tabBtnActive]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isActive }}
    >
      <Text style={[styles.tabBtnText, isActive && styles.tabBtnTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// ─── TemplateThumbnail ────────────────────────────────────────────────────
// Tiny grid representation showing the template layout. Pure RN view —
// scales nicely with parent chip size.

function TemplateThumbnail({ cols, rows }: { cols: number; rows: number }): React.ReactElement {
  const cellSize = 38; // total preview ~38pt square
  return (
    <View style={{ width: cellSize, height: cellSize }}>
      {Array.from({ length: rows }).map((_, r) => (
        <View key={r} style={{ flexDirection: 'row', flex: 1, gap: 2 }}>
          {Array.from({ length: cols }).map((_, c) => (
            <View
              key={`${r}-${c}`}
              style={{
                flex: 1,
                backgroundColor: COLORS.accent,
                opacity: 0.6,
                borderRadius: 2,
                marginBottom: r < rows - 1 ? 2 : 0,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

// ─── PresetChip ────────────────────────────────────────────────────────────

function PresetChip({
  label,
  thumbnailColor,
  isActive,
  onPress,
}: {
  label: string;
  thumbnailColor: string;
  isActive: boolean;
  onPress: () => void;
}): React.ReactElement {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={styles.presetChip}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${label} preset`}
      accessibilityState={{ selected: isActive }}
    >
      <View
        style={[
          styles.presetSwatch,
          { backgroundColor: thumbnailColor },
          isActive && styles.presetSwatchActive,
        ]}
      />
      <Text
        style={[styles.presetLabel, isActive && styles.presetLabelActive]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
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
    paddingHorizontal: SPACING.xs,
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
  topCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: {
    color: COLORS.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  shareBtn: {
    paddingHorizontal: SPACING.xs,
  },
  disabled: { opacity: 0.35 },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    backgroundColor: '#0A0A0A',
    overflow: 'hidden',
    borderRadius: BORDER_RADIUS.sm,
  },
  layer: {
    position: 'absolute',
  },
  layerSelected: {
    borderWidth: 1.5,
    borderColor: COLORS.accent,
  },
  layerImage: {
    width: '100%',
    height: '100%',
  },
  layerText: {
    width: '100%',
    height: '100%',
    textAlignVertical: 'center',
    includeFontPadding: false,
    fontWeight: '600',
  },
  deleteBtnWrap: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: COLORS.background,
  },
  editBtnText: {
    color: COLORS.background,
    fontSize: 14,
    fontWeight: '700',
  },
  deleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: COLORS.background,
  },
  deleteBtnText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    marginTop: -2,
  },
  aspectStrip: {
    flexGrow: 0,
    backgroundColor: COLORS.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  aspectStripContent: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    gap: SPACING.xs,
    alignItems: 'center',
  },
  aspectChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: 'transparent',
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
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
  },
  tabBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    marginRight: SPACING.sm,
  },
  tabBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: COLORS.accent,
  },
  tabBtnText: {
    color: COLORS.textMuted,
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  tabBtnTextActive: {
    color: COLORS.accent,
  },
  tabContent: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.md,
    alignItems: 'center',
    minHeight: 90,
  },
  templateChip: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.xs,
  },
  templateLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: '600',
  },
  bgChip: {
    alignItems: 'center',
    gap: 4,
  },
  bgSwatch: {
    width: 38,
    height: 38,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: 2,
    borderColor: COLORS.border,
  },
  bgSwatchActive: {
    borderColor: COLORS.accent,
  },
  bgLabel: {
    color: COLORS.textMuted,
    fontSize: 9,
    letterSpacing: 0.5,
  },
  bgLabelActive: {
    color: COLORS.accent,
  },
  reorderBtnWrap: {
    position: 'absolute',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4,
  },
  reorderBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(20,20,20,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  reorderBtnText: {
    color: COLORS.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  // Legacy — kept while other code references it. Now unused on screen since
  // the filter strip moved into the tabbed bottom panel.
  presetStrip: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    flexWrap: 'wrap',
  },
  presetChip: {
    alignItems: 'center',
    gap: 2,
    minWidth: 48,
  },
  presetSwatch: {
    width: 36,
    height: 36,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  presetSwatchActive: {
    borderColor: COLORS.accent,
  },
  presetLabel: {
    color: COLORS.textMuted,
    fontSize: 8,
    letterSpacing: 0.5,
    textAlign: 'center',
    maxWidth: 60,
  },
  presetLabelActive: {
    color: COLORS.accent,
  },
});
