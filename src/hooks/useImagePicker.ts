import { useCallback, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';

// ─── useImagePicker ──────────────────────────────────────────────────────────
// Wraps expo-image-picker with permission handling and loading state.

export function useImagePicker() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickImage = useCallback(async (): Promise<string | null> => {
    setError(null);
    setIsLoading(true);
    try {
      // Request permission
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
      return result.assets[0].uri;
    } catch (e) {
      setError('Failed to open image picker.');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { pickImage, isLoading, error };
}
