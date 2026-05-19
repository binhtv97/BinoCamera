// ─── useMultiImagePicker ───────────────────────────────────────────────────
// Multi-select variant of useImagePicker for the v1.4 collage flow. Returns
// an ARRAY of file:// URIs, all HEIC-normalised to JPEG. HEIC normalisation
// runs serially (one at a time) — image-manipulator is heavy and parallel
// calls can OOM on older devices for full-res photos.
//
// Cache lifetime: every converted JPEG is tracked. cleanupConverted() runs
// on unmount and can be called by the consumer (CollageScreen) when the
// canvas is reset. The picker itself doesn't know when the editor is done
// reading them; the consumer owns lifecycle.

import { useCallback, useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';

const HEIC_RE = /\.heic($|\?)/i;

export interface PickedImage {
  uri: string;
  /** True when the URI is a temp HEIC→JPEG conversion (caller may clean). */
  isTemp: boolean;
}

export function useMultiImagePicker() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // All HEIC-converted temp URIs from previous picks — cleaned on next pick
  // or unmount.
  const tempUris = useRef<string[]>([]);

  const cleanupConverted = useCallback(() => {
    for (const u of tempUris.current) {
      try { const f = new File(u); if (f.exists) f.delete(); } catch { /* best-effort */ }
    }
    tempUris.current = [];
  }, []);

  useEffect(() => {
    return () => {
      cleanupConverted();
    };
  }, [cleanupConverted]);

  const pickImages = useCallback(
    async (opts: { selectionLimit?: number } = {}): Promise<PickedImage[]> => {
      setError(null);
      setIsLoading(true);
      try {
        const { status } =
          await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          setError('Permission to access photos was denied.');
          return [];
        }

        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: opts.selectionLimit ?? 9,
          quality: 1,
          orderedSelection: true,
        });

        if (result.canceled || !result.assets?.length) return [];

        // Clean previous temps before producing new ones — bounded cache.
        cleanupConverted();

        const out: PickedImage[] = [];
        for (const asset of result.assets) {
          if (HEIC_RE.test(asset.uri)) {
            const converted = await ImageManipulator.manipulateAsync(
              asset.uri,
              [],
              { compress: 1, format: ImageManipulator.SaveFormat.JPEG },
            );
            tempUris.current.push(converted.uri);
            out.push({ uri: converted.uri, isTemp: true });
          } else {
            out.push({ uri: asset.uri, isTemp: false });
          }
        }
        return out;
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to pick images.';
        // eslint-disable-next-line no-console
        console.warn('[useMultiImagePicker] error:', msg);
        setError(msg);
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    [cleanupConverted],
  );

  return { pickImages, isLoading, error, cleanupConverted };
}
