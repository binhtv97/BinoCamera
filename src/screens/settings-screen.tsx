// ─── settings-screen ─────────────────────────────────────────────────────────
// v1.1 Settings sheet — modal presentation, top + bottom safe-area edges.
// Sections: post-capture review, JPEG quality (segmented), EXIF mode
// (segmented + caption), favorites-only, Limited Library re-prompt, footer.

import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS, SPACING } from '../constants/theme';
import type { RootStackParamList } from '../types';
import { SkiaIcon } from '../components/ui/skia-icon';
import { SettingRow } from '../components/settings/setting-row';
import {
  SegmentedControl,
  type SegmentOption,
} from '../components/settings/segmented-control';
import { useSettings, type ExifMode } from '../hooks/use-settings';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Settings'>;

const QUALITY_OPTIONS: SegmentOption<number>[] = [
  { value: 70, label: '70' },
  { value: 80, label: '80' },
  { value: 85, label: '85' },
  { value: 92, label: '92' },
  { value: 100, label: '100' },
];

const EXIF_OPTIONS: SegmentOption<ExifMode>[] = [
  { value: 'preserve', label: 'Preserve' },
  { value: 'minimal', label: 'Minimal' },
];

// Snap arbitrary stored quality to nearest segmented step.
function snapToStep(q: number): number {
  return QUALITY_OPTIONS.reduce((best, o) =>
    Math.abs(q - o.value) < Math.abs(q - best.value) ? o : best,
  QUALITY_OPTIONS[0]).value;
}

export function SettingsScreen(): React.ReactElement {
  const navigation = useNavigation<Nav>();
  const settings = useSettings();

  const handleClose = React.useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.closeBtn}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Close settings"
          accessibilityHint="Returns to the previous screen"
        >
          <SkiaIcon name="Close" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <View style={styles.closeBtn} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SettingRow
          label="Post-capture review"
          caption={
            settings.postCaptureReview === 'modal'
              ? 'Show the review card after every shot.'
              : 'Save instantly with a brief Saved toast.'
          }
        >
          <Switch
            value={settings.postCaptureReview === 'modal'}
            onValueChange={(v) =>
              settings.setPostCaptureReview(v ? 'modal' : 'instant')
            }
            trackColor={{ false: COLORS.border, true: COLORS.accent }}
            accessibilityLabel="Toggle post-capture review modal"
          />
        </SettingRow>

        <SettingRow
          label="JPEG quality"
          caption={`Saved photos at ${settings.jpegQuality} quality.`}
        >
          <SegmentedControl
            value={snapToStep(settings.jpegQuality)}
            options={QUALITY_OPTIONS}
            onChange={settings.setJpegQuality}
            accessibilityLabel="JPEG quality"
          />
        </SettingRow>

        <SettingRow
          label="EXIF metadata"
          caption="Preserve = full camera metadata. Minimal = only orientation + datetime + software."
        >
          <SegmentedControl
            value={settings.exifMode}
            options={EXIF_OPTIONS}
            onChange={settings.setExifMode}
            accessibilityLabel="EXIF metadata mode"
          />
        </SettingRow>

        <SettingRow
          label="Show favorites only"
          caption="Filter the preset strip to your hearted presets."
        >
          <Switch
            value={settings.favoritesOnly}
            onValueChange={settings.setFavoritesOnly}
            trackColor={{ false: COLORS.border, true: COLORS.accent }}
            accessibilityLabel="Toggle favorites-only preset filter"
          />
        </SettingRow>

        <SettingRow
          label="Re-prompt photo access if limited"
          caption="If iOS grants only Limited Library, prompt to expand once per session."
        >
          <Switch
            value={settings.relimitedRePrompt}
            onValueChange={settings.setRelimitedRePrompt}
            trackColor={{ false: COLORS.border, true: COLORS.accent }}
            accessibilityLabel="Toggle Limited Library re-prompt"
          />
        </SettingRow>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            BinoCamera v1.1.0 — privacy-first film camera
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topBar: {
    height: 56,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xl,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: SPACING.xl,
  },
  footerText: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
});
