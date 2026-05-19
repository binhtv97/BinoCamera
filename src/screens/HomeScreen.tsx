import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useImagePicker } from '../hooks/useImagePicker';
import { useMultiImagePicker } from '../hooks/useMultiImagePicker';
import { useSettings } from '../hooks/use-settings';
import { OnboardingScreen } from './onboarding-screen';
import { RootStackParamList } from '../types';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Home'>;

// ─── HomeScreen ──────────────────────────────────────────────────────────────
// Entry screen — primary "Capture" CTA opens live camera; secondary
// "Select Photo" CTA opens the gallery picker → Editor.
//
// Long-press on the title in __DEV__ deep-links to the dev-only camera-spike
// harness (camera-spike-screen.tsx). Production users never see this affordance.

export function HomeScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { pickImage, isLoading, error } = useImagePicker();
  const {
    pickImages: pickMultiple,
    isLoading: isLoadingMulti,
    error: multiError,
  } = useMultiImagePicker();
  const { isReady: settingsReady, onboardingComplete } = useSettings();

  // Show onboarding overlay on first launch — gated on settingsReady so the
  // default `onboardingComplete=false` doesn't flash before AsyncStorage
  // resolves with the user's real (possibly already-completed) state.
  const [onboardingDismissed, setOnboardingDismissed] = React.useState(false);
  const showOnboarding =
    settingsReady && !onboardingComplete && !onboardingDismissed;

  const handleCapture = () => {
    navigation.navigate('Camera');
  };

  const handlePickImage = async () => {
    const uri = await pickImage();
    if (uri) {
      navigation.navigate('Editor', { imageUri: uri });
    } else if (error) {
      Alert.alert('Error', error);
    }
  };

  const handleCompose = async () => {
    const picked = await pickMultiple({ selectionLimit: 9 });
    if (picked.length === 0) {
      if (multiError) Alert.alert('Error', multiError);
      return;
    }
    if (picked.length < 2) {
      Alert.alert(
        'Pick at least 2 photos',
        'Compose mode arranges multiple photos on a canvas.',
      );
      return;
    }
    navigation.navigate('Collage', { imageUris: picked.map((p) => p.uri) });
  };

  return (
    <View style={styles.container}>
      {/* App title — long-press in __DEV__ navigates to camera-spike-screen */}
      <TouchableOpacity
        activeOpacity={1}
        delayLongPress={800}
        onLongPress={() => {
          if (__DEV__) {
            navigation.navigate('CameraSpike');
          }
        }}
      >
        <View style={styles.header}>
          <Text style={styles.title}>BinoCamera</Text>
          <Text style={styles.subtitle}>Film Color Grading</Text>
        </View>
      </TouchableOpacity>

      {/* Film grain decorative strip */}
      <View style={styles.filmStrip}>
        {Array.from({ length: 6 }).map((_, i) => (
          <View key={i} style={styles.filmFrame} />
        ))}
      </View>

      {/* Primary CTA — open live camera */}
      <TouchableOpacity
        style={styles.primaryButton}
        onPress={handleCapture}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Capture"
        accessibilityHint="Opens the live camera with film filters"
      >
        <Text style={styles.primaryText}>Capture</Text>
      </TouchableOpacity>

      {/* Secondary CTA — gallery picker → Editor */}
      <TouchableOpacity
        style={styles.secondaryButton}
        onPress={handlePickImage}
        activeOpacity={0.8}
        disabled={isLoading}
        accessibilityRole="button"
        accessibilityLabel="Select Photo"
        accessibilityHint="Opens your photo library to pick an image to grade"
      >
        {isLoading ? (
          <ActivityIndicator color={COLORS.textPrimary} />
        ) : (
          <Text style={styles.secondaryText}>Select Photo</Text>
        )}
      </TouchableOpacity>

      {/* Tertiary CTA — multi-image collage composer */}
      <TouchableOpacity
        style={styles.tertiaryButton}
        onPress={handleCompose}
        activeOpacity={0.8}
        disabled={isLoadingMulti}
        accessibilityRole="button"
        accessibilityLabel="Compose"
        accessibilityHint="Picks multiple photos and opens the collage composer"
      >
        {isLoadingMulti ? (
          <ActivityIndicator color={COLORS.accent} />
        ) : (
          <Text style={styles.tertiaryText}>Compose</Text>
        )}
      </TouchableOpacity>

      <Text style={styles.hint}>
        Shoot, grade an existing photo, or compose a collage
      </Text>

      <Modal
        visible={showOnboarding}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setOnboardingDismissed(true)}
      >
        <OnboardingScreen onDone={() => setOnboardingDismissed(true)} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  header: {
    alignItems: 'center',
    marginBottom: SPACING.xxl,
  },
  title: {
    fontSize: 36,
    fontWeight: '300',
    letterSpacing: 8,
    color: COLORS.textPrimary,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 12,
    letterSpacing: 4,
    color: COLORS.accent,
    textTransform: 'uppercase',
    marginTop: SPACING.xs,
  },
  filmStrip: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: SPACING.xxl,
  },
  filmFrame: {
    width: 32,
    height: 22,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  primaryButton: {
    backgroundColor: COLORS.accent,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xxl,
    borderRadius: BORDER_RADIUS.full,
    minWidth: 220,
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  primaryText: {
    color: COLORS.background,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 1,
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xxl,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    minWidth: 220,
    alignItems: 'center',
  },
  secondaryText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 1,
  },
  tertiaryButton: {
    backgroundColor: 'transparent',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    borderRadius: BORDER_RADIUS.full,
    minWidth: 220,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  tertiaryText: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 2,
  },
  hint: {
    marginTop: SPACING.md,
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
