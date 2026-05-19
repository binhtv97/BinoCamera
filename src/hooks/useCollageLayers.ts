// ─── useCollageLayers ──────────────────────────────────────────────────────
// Owns the layer list for the collage editor + per-layer SharedValue handles.
// SharedValues live OUTSIDE React state so worklets can mutate them on the
// UI thread without triggering renders.
//
// Layer add layout: N images get tiled in a grid by default. Each image
// initially fits within its grid cell at ~80% scale so the user can see
// neighbours; final positioning is then user-driven via gestures.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image as RNImage } from 'react-native';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { CollageLayerData, TextLayerData } from '../types';

export interface CollageLayer {
  data: CollageLayerData;
  // UI-thread mutable transform.
  x: SharedValue<number>;
  y: SharedValue<number>;
  scale: SharedValue<number>;
  rotation: SharedValue<number>;
}

interface UseCollageLayersOpts {
  canvasSize: { w: number; h: number };
}

/**
 * Compute an initial grid layout for N layers inside a canvas. Returns
 * per-layer center positions + uniform scale.
 *
 * 1 image → centred
 * 2 images → side-by-side (or stacked if portrait canvas)
 * 3-4 images → 2x2 grid (3 places empty quadrant centred at top-left)
 * 5-6 → 3x2 grid
 * 7-9 → 3x3 grid
 */
function gridLayout(
  count: number,
  canvasW: number,
  canvasH: number,
  imageDimsList: Array<{ w: number; h: number }>,
): Array<{ x: number; y: number; scale: number }> {
  if (count <= 0) return [];

  let cols: number;
  let rows: number;
  if (count === 1) { cols = 1; rows = 1; }
  else if (count === 2) {
    cols = canvasW >= canvasH ? 2 : 1;
    rows = canvasW >= canvasH ? 1 : 2;
  }
  else if (count <= 4) { cols = 2; rows = 2; }
  else if (count <= 6) { cols = 3; rows = 2; }
  else                 { cols = 3; rows = 3; }

  const cellW = canvasW / cols;
  const cellH = canvasH / rows;
  // Initial fit per cell: scale image so it fits ~80% of cell, contain-style.
  const out: Array<{ x: number; y: number; scale: number }> = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = cellW * (col + 0.5);
    const cy = cellH * (row + 0.5);
    const dims = imageDimsList[i];
    const containScale = Math.min(cellW / dims.w, cellH / dims.h) * 0.85;
    out.push({ x: cx, y: cy, scale: containScale });
  }
  return out;
}

export function useCollageLayers(opts: UseCollageLayersOpts) {
  // Source of truth — layer metadata. SharedValues live alongside in `svRefs`
  // keyed by layer.id (set/get below).
  const [layers, setLayers] = useState<CollageLayerData[]>([]);

  // Map<id, { x, y, scale, rotation }> kept in a ref so we can reuse SV
  // instances across renders (creating SVs inside render is fine but stable
  // refs avoid the ref churn we'd otherwise get).
  type SVSet = {
    x: SharedValue<number>;
    y: SharedValue<number>;
    scale: SharedValue<number>;
    rotation: SharedValue<number>;
  };
  const svMap = useRef<Map<string, SVSet>>(new Map());

  // ──────────────────────────────────────────────────────────────────────────
  // ⚠️ NOTE: SharedValue creation has to happen inside a hook call (hook
  // rules). We can't call useSharedValue conditionally per layer at render
  // time. The pattern we use:
  //   • A fixed pool of N (=9) "slot" SVs is allocated upfront below.
  //   • addLayer assigns the next free slot pair to the new layer.
  // This keeps hook order stable while supporting up to 9 layers (matches the
  // multi-image picker's selectionLimit).
  // ──────────────────────────────────────────────────────────────────────────
  const MAX_LAYERS = 9;
  const slotX0 = useSharedValue(0); const slotY0 = useSharedValue(0); const slotS0 = useSharedValue(1); const slotR0 = useSharedValue(0);
  const slotX1 = useSharedValue(0); const slotY1 = useSharedValue(0); const slotS1 = useSharedValue(1); const slotR1 = useSharedValue(0);
  const slotX2 = useSharedValue(0); const slotY2 = useSharedValue(0); const slotS2 = useSharedValue(1); const slotR2 = useSharedValue(0);
  const slotX3 = useSharedValue(0); const slotY3 = useSharedValue(0); const slotS3 = useSharedValue(1); const slotR3 = useSharedValue(0);
  const slotX4 = useSharedValue(0); const slotY4 = useSharedValue(0); const slotS4 = useSharedValue(1); const slotR4 = useSharedValue(0);
  const slotX5 = useSharedValue(0); const slotY5 = useSharedValue(0); const slotS5 = useSharedValue(1); const slotR5 = useSharedValue(0);
  const slotX6 = useSharedValue(0); const slotY6 = useSharedValue(0); const slotS6 = useSharedValue(1); const slotR6 = useSharedValue(0);
  const slotX7 = useSharedValue(0); const slotY7 = useSharedValue(0); const slotS7 = useSharedValue(1); const slotR7 = useSharedValue(0);
  const slotX8 = useSharedValue(0); const slotY8 = useSharedValue(0); const slotS8 = useSharedValue(1); const slotR8 = useSharedValue(0);

  const slots: SVSet[] = useMemo(
    () => [
      { x: slotX0, y: slotY0, scale: slotS0, rotation: slotR0 },
      { x: slotX1, y: slotY1, scale: slotS1, rotation: slotR1 },
      { x: slotX2, y: slotY2, scale: slotS2, rotation: slotR2 },
      { x: slotX3, y: slotY3, scale: slotS3, rotation: slotR3 },
      { x: slotX4, y: slotY4, scale: slotS4, rotation: slotR4 },
      { x: slotX5, y: slotY5, scale: slotS5, rotation: slotR5 },
      { x: slotX6, y: slotY6, scale: slotS6, rotation: slotR6 },
      { x: slotX7, y: slotY7, scale: slotS7, rotation: slotR7 },
      { x: slotX8, y: slotY8, scale: slotS8, rotation: slotR8 },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Tracks which slot each layer.id occupies.
  const slotByLayerId = useRef<Map<string, number>>(new Map());
  const usedSlots = useRef<Set<number>>(new Set());

  /** Set the layers in one go (e.g. on screen load from picker). */
  const setInitialLayers = useCallback(
    async (uris: string[]) => {
      if (uris.length === 0) return;
      // Read image dimensions for each — needed for grid layout.
      const dims = await Promise.all(
        uris.map(
          (u) =>
            new Promise<{ w: number; h: number }>((resolve) =>
              RNImage.getSize(
                u,
                (w, h) => resolve({ w, h }),
                () => resolve({ w: 1, h: 1 }),
              ),
            ),
        ),
      );
      const positions = gridLayout(
        uris.length,
        opts.canvasSize.w,
        opts.canvasSize.h,
        dims,
      );

      slotByLayerId.current.clear();
      usedSlots.current.clear();

      const newLayers: CollageLayerData[] = uris.map((uri, i) => {
        const id = `layer_${Date.now()}_${i}`;
        const pos = positions[i] ?? { x: opts.canvasSize.w / 2, y: opts.canvasSize.h / 2, scale: 1 };
        // Assign slot i.
        slotByLayerId.current.set(id, i);
        usedSlots.current.add(i);
        // Initialise the SVs in this slot.
        slots[i].x.value = pos.x;
        slots[i].y.value = pos.y;
        slots[i].scale.value = pos.scale;
        slots[i].rotation.value = 0;
        return {
          id,
          kind: 'image',
          uri,
          width: dims[i].w,
          height: dims[i].h,
          zIndex: i,
          initial: {
            x: pos.x,
            y: pos.y,
            scale: pos.scale,
            rotation: 0,
          },
        };
      });
      setLayers(newLayers);
    },
    [opts.canvasSize.w, opts.canvasSize.h, slots],
  );

  /**
   * Append a text or sticker layer (both are text under the hood — sticker
   * is just a short emoji string). Auto-sized via `fontSize × charCount`
   * approximation since we can't easily measure text without rendering.
   * Positions the layer at canvas centre on top of the existing stack.
   */
  const addTextLayer = useCallback(
    (input: {
      text: string;
      color: string;
      fontSize: number;
      align: 'left' | 'center' | 'right';
      variant: 'plain' | 'sticker';
    }) => {
      // Find a free slot.
      let slotIdx = -1;
      for (let i = 0; i < MAX_LAYERS; i++) {
        if (!usedSlots.current.has(i)) { slotIdx = i; break; }
      }
      if (slotIdx === -1) {
        // eslint-disable-next-line no-console
        console.warn('[useCollageLayers] no free slot — max layers reached');
        return null;
      }
      const id = `layer_${Date.now()}_text`;
      // Rough text bounds: fontSize × 0.6 per character (proportional fonts
      // average ~0.6 em). Height ≈ fontSize × 1.2 (with leading). These are
      // approximations — final export pass measures via Skia.Paragraph for
      // pixel accuracy.
      const approxW = Math.max(40, input.fontSize * input.text.length * 0.6);
      const approxH = Math.max(40, input.fontSize * 1.2);
      const cx = opts.canvasSize.w / 2;
      const cy = opts.canvasSize.h / 2;
      slotByLayerId.current.set(id, slotIdx);
      usedSlots.current.add(slotIdx);
      slots[slotIdx].x.value = cx;
      slots[slotIdx].y.value = cy;
      slots[slotIdx].scale.value = 1;
      slots[slotIdx].rotation.value = 0;

      // Z-index on top of current max.
      setLayers((prev) => {
        const maxZ = prev.reduce((m, l) => Math.max(m, l.zIndex), -1);
        const layer: CollageLayerData = {
          id,
          kind: 'text',
          text: input.text,
          color: input.color,
          fontSize: input.fontSize,
          align: input.align,
          variant: input.variant,
          width: approxW,
          height: approxH,
          zIndex: maxZ + 1,
          initial: { x: cx, y: cy, scale: 1, rotation: 0 },
        };
        return [...prev, layer];
      });
      return id;
    },
    [opts.canvasSize.w, opts.canvasSize.h, slots, MAX_LAYERS],
  );

  /** Update an existing text layer's content (e.g. user re-edits). */
  const updateTextLayer = useCallback(
    (
      layerId: string,
      patch: Partial<{
        text: string;
        color: string;
        fontSize: number;
        align: 'left' | 'center' | 'right';
      }>,
    ) => {
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== layerId || l.kind !== 'text') return l;
          const next: TextLayerData = { ...l, ...patch };
          // Re-approximate bounds if text or fontSize changed.
          if (patch.text != null || patch.fontSize != null) {
            next.width = Math.max(40, next.fontSize * next.text.length * 0.6);
            next.height = Math.max(40, next.fontSize * 1.2);
          }
          return next;
        }),
      );
    },
    [],
  );

  const getSv = useCallback(
    (layerId: string): SVSet | null => {
      const idx = slotByLayerId.current.get(layerId);
      if (idx == null) return null;
      return slots[idx];
    },
    [slots],
  );

  const removeLayer = useCallback((layerId: string) => {
    const idx = slotByLayerId.current.get(layerId);
    if (idx != null) {
      slotByLayerId.current.delete(layerId);
      usedSlots.current.delete(idx);
    }
    setLayers((prev) => prev.filter((l) => l.id !== layerId));
  }, []);

  const bringToFront = useCallback((layerId: string) => {
    setLayers((prev) => {
      const maxZ = prev.reduce((m, l) => Math.max(m, l.zIndex), 0);
      return prev.map((l) =>
        l.id === layerId ? { ...l, zIndex: maxZ + 1 } : l,
      );
    });
  }, []);

  const sendToBack = useCallback((layerId: string) => {
    setLayers((prev) => {
      const minZ = prev.reduce((m, l) => Math.min(m, l.zIndex), 0);
      return prev.map((l) =>
        l.id === layerId ? { ...l, zIndex: minZ - 1 } : l,
      );
    });
  }, []);

  /**
   * Re-layout existing layers into a list of target cells. Each cell is a
   * `{ x, y, w, h }` rect in canvas-pixel coords. Layers are zipped 1:1 with
   * cells in their current zIndex order; surplus layers (more than cells)
   * keep their current transform; surplus cells (more cells than layers)
   * are simply not filled.
   *
   * Used by template grids (Phase F): user picks a layout → existing N
   * images get auto-arranged into the grid, replacing whatever free-form
   * arrangement they had.
   */
  const layoutToCells = useCallback(
    (cells: Array<{ x: number; y: number; w: number; h: number }>) => {
      // Pair each layer (zIndex-asc) with its SVSet slot. Use the data list
      // here — collageLayers (the memoised sorted view) isn't a stable deps
      // target inside the hook itself.
      const ordered = [...layers].sort((a, b) => a.zIndex - b.zIndex);
      for (let i = 0; i < ordered.length && i < cells.length; i++) {
        const data = ordered[i];
        const sv = getSv(data.id);
        if (sv == null) continue;
        const cell = cells[i];
        const cx = cell.x + cell.w / 2;
        const cy = cell.y + cell.h / 2;
        // Contain-fit at ~95% of cell to leave a thin gutter.
        const fit = Math.min(
          cell.w / data.width,
          cell.h / data.height,
        ) * 0.95;
        sv.x.value = cx;
        sv.y.value = cy;
        sv.scale.value = fit;
        sv.rotation.value = 0;
      }
    },
    [layers, getSv],
  );

  /** Build the combined Layer[] view for rendering. */
  const collageLayers: CollageLayer[] = useMemo(
    () =>
      layers
        .map((data) => {
          const sv = getSv(data.id);
          if (sv == null) return null;
          return { data, ...sv };
        })
        .filter((x): x is CollageLayer => x != null)
        .sort((a, b) => a.data.zIndex - b.data.zIndex),
    [layers, getSv],
  );

  // Reset all slot SVs on full unmount (defensive — JSI hosts get GC'd
  // anyway but this is cheap).
  useEffect(() => {
    return () => {
      for (const s of slots) {
        s.x.value = 0; s.y.value = 0; s.scale.value = 1; s.rotation.value = 0;
      }
    };
  }, [slots]);

  // ── Canvas-size watcher ───────────────────────────────────────────────────
  // When the user changes aspect ratio (canvas dims change), proportionally
  // re-position layers so their RELATIVE placement is preserved. A layer
  // that was at canvas-centre stays at the new canvas-centre instead of
  // ending up off-screen because the absolute pixel position no longer maps
  // to the new bounds. Layer scale is NOT rescaled — image pixel size
  // shouldn't shrink just because the user picked a taller aspect.
  const prevCanvas = useRef<{ w: number; h: number }>({
    w: opts.canvasSize.w,
    h: opts.canvasSize.h,
  });
  useEffect(() => {
    const next = opts.canvasSize;
    const prev = prevCanvas.current;
    if (prev.w === next.w && prev.h === next.h) return;
    if (prev.w <= 0 || prev.h <= 0) {
      prevCanvas.current = { ...next };
      return;
    }
    const sx = next.w / prev.w;
    const sy = next.h / prev.h;
    for (const idx of usedSlots.current) {
      slots[idx].x.value *= sx;
      slots[idx].y.value *= sy;
    }
    prevCanvas.current = { ...next };
  }, [opts.canvasSize.w, opts.canvasSize.h, slots, opts.canvasSize]);

  return {
    layers: collageLayers,
    setInitialLayers,
    addTextLayer,
    updateTextLayer,
    removeLayer,
    bringToFront,
    sendToBack,
    layoutToCells,
    getSv,
    MAX_LAYERS,
  };
}
