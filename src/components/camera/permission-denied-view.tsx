// ─── permission-denied-view ─────────────────────────────────────────────────
// UX State 2 + v1.1 dual-deny: when Photos read is ALSO denied, replace
// "Use a photo instead" with a second Settings CTA and extend body copy.
// Re-checks Photos perm on AppState foreground (mirrors camera re-check).

import React from 'react';
import {
  AppState,
  type AppStateStatus,
  Linking,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as MediaLibrary from 'expo-media-library';
import { COLORS } from '../../constants/theme';
import { SkiaIcon } from '../ui/skia-icon';
import { permissionDeniedStyles as styles } from './permission-denied-styles';

interface Props {
  onClose: () => void;
  onUsePhotoInstead: () => void;
}

export function PermissionDeniedView({
  onClose,
  onUsePhotoInstead,
}: Props): React.ReactElement {
  // Track the photos permission separately. Camera is already denied (this
  // view exists because of that). On mount AND on foreground, re-read.
  const [photosDenied, setPhotosDenied] = React.useState<boolean>(false);

  // Only 'denied' flips dual-deny copy (not 'undetermined').
  const checkPhotos = React.useCallback(async () => {
    try {
      const res = await MediaLibrary.getPermissionsAsync();
      setPhotosDenied(res.status === 'denied');
    } catch {
      setPhotosDenied(false);
    }
  }, []);

  React.useEffect(() => { void checkPhotos(); }, [checkPhotos]);
  React.useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if (next === 'active') void checkPhotos();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [checkPhotos]);

  const handleOpenSettings = React.useCallback(async () => {
    try { await Linking.openSettings(); }
    catch { void Linking.openURL('app-settings:'); }
  }, []);

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.closeBtn}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close camera"
        accessibilityHint="Returns to home"
      >
        <SkiaIcon name="Close" size={24} color={COLORS.textPrimary} />
      </TouchableOpacity>

      <View style={styles.content}>
        <View style={styles.glyphFrame}>
          <Text style={styles.glyphChar}>📷</Text>
          <Text style={styles.glyphSlash}>✕</Text>
        </View>

        <Text style={styles.title}>Camera access denied</Text>

        <Text style={styles.body}>
          BinoCamera needs the camera to show the live film preview and
          capture photos. Turn it on in Settings.
        </Text>

        {photosDenied && (
          <Text style={styles.body}>
            Photo library access is also denied. Both must be enabled to
            continue.
          </Text>
        )}

        <TouchableOpacity
          style={styles.primaryCta}
          onPress={handleOpenSettings}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Open Settings"
          accessibilityHint="Opens system settings so you can enable camera access for BinoCamera"
        >
          <Text style={styles.primaryText}>Open Settings</Text>
        </TouchableOpacity>

        {photosDenied ? (
          <TouchableOpacity
            style={styles.secondaryCtaBordered}
            onPress={handleOpenSettings}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Enable photo library access"
            accessibilityHint="Opens system settings so you can enable photo library access"
          >
            <Text style={styles.secondaryBorderedText}>Enable photo library access</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.secondaryCta}
            onPress={onUsePhotoInstead}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel="Use a photo instead"
            accessibilityHint="Returns home so you can pick an existing photo to grade"
          >
            <Text style={styles.secondaryText}>Use a photo instead</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

