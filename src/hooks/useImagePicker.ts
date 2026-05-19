import { useCallback, useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';

// ─── useImagePicker ──────────────────────────────────────────────────────────
// Wraps expo-image-picker with permission handling and loading state.
//
// HEIC normalization: iPhone Photos stores most pictures as HEIC. Skia 2.x's
// `useImage` cannot decode HEIC directly, so any picked .heic gets converted
// to JPEG via expo-image-manipulator before we hand it off to the editor.
// JPEGs pass through unchanged.
//
// CACHE LIFETIME: each HEIC pick writes a fresh JPEG into the system cache
// directory. Without cleanup these accumulate (iOS only reclaims cache when
// the device is under storage pressure). We track converted URIs and best-
// effort delete the previous one whenever a new pick happens, and again on
// unmount. The editor reads the URI synchronously into a Skia decoded image
// in `useImage()`, so the file is safe to delete once the editor has loaded
// — but to be conservative we only delete the *previous* converted file
// when starting a new pick (the in-flight URI stays alive while editor reads
// it), and again on unmount once the editor screen is gone.

export function useImagePicker() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Track the most recent HEIC→JPEG temp so we can clean it up on the next
  // pick (or on unmount).
  const lastConvertedUriRef = useRef<string | null>(null);

  const cleanupLastConverted = useCallback(() => {
    const prev = lastConvertedUriRef.current;
    if (prev == null) return;
    lastConvertedUriRef.current = null;
    try {
      const f = new File(prev);
      if (f.exists) f.delete();
    } catch {
      // Best-effort — iOS will reclaim cache eventually if delete fails.
    }
  }, []);

  // Unmount cleanup so we don't strand a converted JPEG when the user
  // navigates away from the editor.
  useEffect(() => {
    return () => {
      cleanupLastConverted();
    };
  }, [cleanupLastConverted]);

  const pickImage = useCallback(async (): Promise<string | null> => {
    setError(null);
    setIsLoading(true);
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        setError('Permission to access photos was denied.');
        return null;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });

      if (result.canceled || !result.assets?.[0]) return null;
      const uri = result.assets[0].uri;

      // Normalize HEIC → JPEG so Skia's `useImage` can decode it. Delete
      // any previously-converted temp before producing a new one — keeps
      // cache footprint bounded to one HEIC's worth even on repeated picks.
      if (uri.toLowerCase().endsWith('.heic')) {
        cleanupLastConverted();
        const converted = await ImageManipulator.manipulateAsync(
          uri,
          [],
          { compress: 1, format: ImageManipulator.SaveFormat.JPEG },
        );
        lastConvertedUriRef.current = converted.uri;
        return converted.uri;
      }
      return uri;
    } catch (e) {
      setError('Failed to open image picker.');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [cleanupLastConverted]);

  return { pickImage, isLoading, error };
}
