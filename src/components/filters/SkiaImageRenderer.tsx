// ─── SkiaImageRenderer ──────────────────────────────────────────────────────
// Editor preview using the proven <Group layer={paint}> + paint.setImageFilter
// pattern. The full v1.3 SkSL pipeline (ColorMatrix + Tone Curve + HSL +
// Split Toning) is wrapped in an SkImageFilter and attached to the paint —
// the same composition model `<ColorMatrix>` uses, just with our runtime
// effect instead of a built-in matrix filter.
//
// Why this pattern: in `@shopify/react-native-skia@2.6.2`, putting
// `<RuntimeShader>` (the shader-style runtime effect node) as a child of
// `<Image>` does NOT reliably render the underlying photo on iPhone — the
// image goes blank. `<Image>`-as-a-source + paint-level ImageFilter is the
// canonical way Skia composes: it round-trips through the same code path
// the built-in `<ColorMatrix>` uses (both are paint-attached filters). The
// preview now matches the saved-photo output 1:1 (same SkSL effect runs in
// both paths via `getColorImageFilter`).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { File } from 'expo-file-system';
import {
  Canvas,
  Image,
  useImage,
  Fill,
  Group,
  rect,
  Skia,
  type SkImageFilter,
  type SkPaint,
} from '@shopify/react-native-skia';
import { ImageAdjustments } from '../../types';
import {
  getGrainOpacity,
  getVignetteOpacity,
} from '../../services/colorMatrix';
import { getColorImageFilter } from '../../services/color-shader';
import { COLORS } from '../../constants/theme';

interface Props {
  imageUri: string;
  adjustments: ImageAdjustments;
  isComparing: boolean;
  width: number;
  height: number;
}

/**
 * Build a paint with the v1.3 runtime ImageFilter attached.
 *
 * MEMORY: a previous version allocated a new SkPaint + new SkImageFilter on
 * every `adjustments` change. Editor slider drags emit ~10 updates/sec, so a
 * 30s tweak session leaked 300+ Skia HostObjects until JS GC happened to
 * run — and the runtime-shader filters hold compiled SkSL + uniform storage
 * on the GPU, not just heap. Now we keep ONE paint for the component's
 * lifetime and swap its ImageFilter in-place. The previous filter ref is
 * disposed explicitly so its native memory is reclaimed immediately rather
 * than on the next GC pass.
 */
function useColorFilterPaint(adjustments: ImageAdjustments): SkPaint {
  const paintRef = useRef<SkPaint | null>(null);
  if (paintRef.current === null) {
    paintRef.current = Skia.Paint();
  }
  const paint = paintRef.current;

  // Track current filter so we can dispose it before swapping. Skia paints
  // hold a strong ref while attached — only safe to dispose the *previous*
  // one once a successor has been attached, not while still in use.
  const filterRef = useRef<SkImageFilter | null>(null);

  useMemo(() => {
    const next = getColorImageFilter(adjustments);
    paint.setImageFilter(next);
    const prev = filterRef.current;
    filterRef.current = next;
    // dispose() exists on the JSI ref-counted host object in
    // @shopify/react-native-skia ≥1.x. Cheap no-op if already released.
    prev?.dispose?.();
  }, [paint, adjustments]);

  // Final cleanup on unmount — release the last filter we created.
  useEffect(() => {
    return () => {
      filterRef.current?.dispose?.();
      filterRef.current = null;
    };
  }, []);

  return paint;
}

// Load-state classifier for the editor preview. `useImage` is a binary
// hook (returns SkImage|null) — it doesn't surface "loading" vs "failed".
// To give the user real feedback when an image won't decode (corrupt file,
// path was reaped while editor was suspended, unsupported HEIC variant, ...)
// we (a) check that the file actually exists synchronously on mount, and
// (b) fall back to an error state if useImage hasn't produced a SkImage
// after a reasonable timeout.
const LOAD_TIMEOUT_MS = 6000;

type LoadStatus = 'loading' | 'ready' | 'missing' | 'timeout';

function useLoadStatus(imageUri: string, image: ReturnType<typeof useImage>): LoadStatus {
  const [status, setStatus] = useState<LoadStatus>('loading');

  // File-exists check is cheap and catches the "stale URI" case immediately —
  // user navigated away mid-decode, cleanup nuked the file, then editor
  // remounted on the same URI.
  useEffect(() => {
    setStatus('loading');
    try {
      const f = new File(imageUri);
      if (!f.exists) {
        setStatus('missing');
        return;
      }
    } catch {
      setStatus('missing');
      return;
    }
  }, [imageUri]);

  // Once useImage produces a SkImage we're done.
  useEffect(() => {
    if (image != null) setStatus('ready');
  }, [image]);

  // Timeout fallback — if decoding doesn't complete in LOAD_TIMEOUT_MS,
  // surface a recoverable error rather than spinning forever.
  useEffect(() => {
    if (image != null) return;
    if (status !== 'loading') return;
    const t = setTimeout(() => setStatus((s) => (s === 'loading' ? 'timeout' : s)), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [image, status]);

  return status;
}

export function SkiaImageRenderer({
  imageUri,
  adjustments,
  isComparing,
  width,
  height,
}: Props) {
  const image = useImage(imageUri);
  const filterPaint = useColorFilterPaint(adjustments);
  const grainOpacity = useMemo(() => getGrainOpacity(adjustments), [adjustments]);
  const vignetteOpacity = useMemo(() => getVignetteOpacity(adjustments), [adjustments]);
  const loadStatus = useLoadStatus(imageUri, image);

  if (loadStatus === 'missing' || loadStatus === 'timeout') {
    const msg =
      loadStatus === 'missing'
        ? 'Image not found.'
        : 'Image is taking too long to load.';
    return (
      <View style={[{ width, height }, styles.errorBox]}>
        <Text style={styles.errorTitle}>Could not load photo</Text>
        <Text style={styles.errorBody}>{msg}</Text>
      </View>
    );
  }

  if (!image) {
    return (
      <View style={[{ width, height }, styles.loading]}>
        <ActivityIndicator color={COLORS.textSecondary} />
      </View>
    );
  }

  // Contain-fit math.
  const imgW = image.width();
  const imgH = image.height();
  const scale = Math.min(width / imgW, height / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const offsetX = (width - drawW) / 2;
  const offsetY = (height - drawH) / 2;

  // Compare-mode clip rects.
  const leftClip  = rect(0,         0, width / 2, height);
  const rightClip = rect(width / 2, 0, width / 2, height);

  return (
    <View style={{ width, height, backgroundColor: COLORS.background }}>
      <Canvas style={{ width, height }}>

        {isComparing ? (
          <>
            {/* LEFT — original, no filter */}
            <Group clip={leftClip}>
              <Image
                image={image}
                x={offsetX}
                y={offsetY}
                width={drawW}
                height={drawH}
                fit="contain"
              />
            </Group>

            {/* RIGHT — full v1.3 pipeline via runtime ImageFilter on a layer */}
            <Group clip={rightClip}>
              <Group layer={filterPaint}>
                <Image
                  image={image}
                  x={offsetX}
                  y={offsetY}
                  width={drawW}
                  height={drawH}
                  fit="contain"
                />
              </Group>
            </Group>

            <Fill
              color="rgba(201,169,110,1)"
              clip={rect(width / 2 - 1, 0, 2, height)}
            />
          </>
        ) : (
          <>
            {/* Full image — full v1.3 pipeline via runtime ImageFilter */}
            <Group layer={filterPaint}>
              <Image
                image={image}
                x={offsetX}
                y={offsetY}
                width={drawW}
                height={drawH}
                fit="contain"
              />
            </Group>

            {vignetteOpacity > 0 && (
              // Clip vignette + grain to the actual image bounds (drawW×drawH
              // at offset offsetX/offsetY) — not the full canvas. For
              // non-square photos (e.g. 4:3 on a square preview canvas) the
              // canvas has letterbox bars; the old version darkened those
              // too, which read as a black border outside the photo. Now
              // the vignette/grain only affects pixels that actually contain
              // image data.
              <>
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.55).toFixed(2)})`}
                  clip={rect(offsetX, offsetY, drawW, drawH * 0.22)} />
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.55).toFixed(2)})`}
                  clip={rect(offsetX, offsetY + drawH * 0.78, drawW, drawH * 0.22)} />
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.4).toFixed(2)})`}
                  clip={rect(offsetX, offsetY, drawW * 0.15, drawH)} />
                <Fill color={`rgba(0,0,0,${(vignetteOpacity * 0.4).toFixed(2)})`}
                  clip={rect(offsetX + drawW * 0.85, offsetY, drawW * 0.15, drawH)} />
              </>
            )}

            {grainOpacity > 0 && (
              <Fill
                color={`rgba(110,95,75,${(grainOpacity * 0.13).toFixed(2)})`}
                clip={rect(offsetX, offsetY, drawW, drawH)}
              />
            )}
          </>
        )}

      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  errorTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 6,
  },
  errorBody: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
});
