// ─── onboarding-screen ──────────────────────────────────────────────────────
// First-launch carousel — 3 slides explaining what BinoCamera does. Shows
// once per user; completion flag persisted via useSettings().onboardingComplete.
//
// Layout: full-screen swipeable pager (FlatList with paging), bottom dots
// + Skip / Next CTA. The last slide's Next becomes "Get started" and calls
// completeOnboarding().
//
// Reach: this screen is conditionally presented from HomeScreen — first
// mount after isReady when onboardingComplete=false → overlay. Once user
// hits Get started, it dismisses and never reappears unless settings are
// cleared.

import React, { useCallback, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { useSettings } from '../hooks/use-settings';
import { tapLight, notifySuccess } from '../services/haptics';

interface Slide {
  key: string;
  glyph: string;
  title: string;
  body: string;
}

const SLIDES: ReadonlyArray<Slide> = [
  {
    key: 'shoot',
    glyph: '◐',
    title: 'Shoot or pick.',
    body:
      'Open the camera and capture with a film preset already applied — or pick a photo from your library to grade later.',
  },
  {
    key: 'presets',
    glyph: '⊙',
    title: '28 film presets.',
    body:
      'From Kodak Portra to Cinestill 800T to Ilford HP5. Tap a preset in the strip to apply, swipe to compare.',
  },
  {
    key: 'custom',
    glyph: '✦',
    title: 'Make your own.',
    body:
      'Tweak any preset with sliders, tone curve, HSL, split toning. Save your version as a custom preset for later.',
  },
];

const { width: SCREEN_W } = Dimensions.get('window');

interface Props {
  onDone: () => void;
}

export function OnboardingScreen({ onDone }: Props): React.ReactElement {
  const { completeOnboarding } = useSettings();
  const listRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);

  const handleNext = useCallback(() => {
    if (index < SLIDES.length - 1) {
      const next = index + 1;
      tapLight();
      listRef.current?.scrollToIndex({ index: next, animated: true });
      setIndex(next);
      return;
    }
    // Last slide → finish.
    notifySuccess();
    completeOnboarding();
    onDone();
  }, [index, completeOnboarding, onDone]);

  const handleSkip = useCallback(() => {
    tapLight();
    completeOnboarding();
    onDone();
  }, [completeOnboarding, onDone]);

  const handleMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const i = Math.round(x / SCREEN_W);
      const clamped = Math.max(0, Math.min(i, SLIDES.length - 1));
      if (clamped !== index) setIndex(clamped);
    },
    [index],
  );

  const renderItem: ListRenderItem<Slide> = useCallback(
    ({ item }) => (
      <View style={[styles.slide, { width: SCREEN_W }]}>
        <Text style={styles.glyph}>{item.glyph}</Text>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.body}>{item.body}</Text>
      </View>
    ),
    [],
  );

  const isLast = index === SLIDES.length - 1;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={handleSkip}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Skip onboarding"
        >
          <Text style={styles.skip}>Skip</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(s) => s.key}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleMomentumEnd}
        getItemLayout={(_, i) => ({
          length: SCREEN_W,
          offset: SCREEN_W * i,
          index: i,
        })}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={[
                styles.dot,
                i === index && styles.dotActive,
              ]}
            />
          ))}
        </View>
        <TouchableOpacity
          style={styles.cta}
          onPress={handleNext}
          accessibilityRole="button"
          accessibilityLabel={isLast ? 'Get started' : 'Next'}
        >
          <Text style={styles.ctaText}>
            {isLast ? 'Get started' : 'Next'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topBar: {
    height: 44,
    paddingHorizontal: SPACING.lg,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  skip: {
    color: COLORS.textMuted,
    fontSize: 13,
    letterSpacing: 1,
  },
  slide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  glyph: {
    color: COLORS.accent,
    fontSize: 80,
    marginBottom: SPACING.xl,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 24,
    fontWeight: '300',
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginBottom: SPACING.md,
    textAlign: 'center',
  },
  body: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 320,
  },
  footer: {
    paddingBottom: SPACING.lg,
    alignItems: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: SPACING.lg,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.border,
  },
  dotActive: {
    backgroundColor: COLORS.accent,
    width: 18,
  },
  cta: {
    backgroundColor: COLORS.accent,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xxl,
    borderRadius: BORDER_RADIUS.full,
    minWidth: 220,
    alignItems: 'center',
  },
  ctaText: {
    color: COLORS.background,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 1,
  },
});
