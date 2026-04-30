import { useCallback, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

// ─── useImagePicker ──────────────────────────────────────────────────────────
// Wraps expo-image-picker with permission handling and loading state.
//
// HEIC normalization: iPhone Photos stores most pictures as HEIC. Skia 2.x's
// `useImage` cannot decode HEIC directly, so any picked .heic gets converted
// to JPEG via expo-image-manipulator before we hand it off to the editor.
// JPEGs pass through unchanged.

export function useImagePicker() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

      // Normalize HEIC → JPEG so Skia's `useImage` can decode it.
      if (uri.toLowerCase().endsWith('.heic')) {
        const converted = await ImageManipulator.manipulateAsync(
          uri,
          [],
          { compress: 1, format: ImageManipulator.SaveFormat.JPEG },
        );
        return converted.uri;
      }
      return uri;
    } catch (e) {
      setError('Failed to open image picker.');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { pickImage, isLoading, error };
}
