// ─── sticker-picker ────────────────────────────────────────────────────────
// Modal grid emoji picker for v1.4 collage stickers. Each picked emoji
// becomes a text layer with `variant: 'sticker'` and a fixed large fontSize
// so it reads as a sticker rather than typed text.
//
// Emoji set is hand-curated for general collage use — faces, hearts, party,
// nature. Extending it is a one-line edit to STICKERS below.

import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { selection } from '../../services/haptics';

interface Props {
  visible: boolean;
  onCancel: () => void;
  onPick: (emoji: string) => void;
}

const STICKERS: ReadonlyArray<string> = [
  // Faces
  '😀', '😂', '🥰', '😎', '🤩', '😍', '🤔', '😴',
  // Hearts
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '💕',
  // Party
  '🎉', '🎊', '🥳', '✨', '🎁', '🎂', '🍾', '🥂',
  // Nature / objects
  '☀️', '🌙', '⭐', '🌟', '🌈', '🔥', '💫', '⚡',
  '🌸', '🌺', '🌻', '🌷', '🌹', '🍀', '🍒', '🍓',
  // Symbols
  '👍', '👏', '🙌', '💪', '✌️', '🤝', '🙏', '💯',
];

const STICKERS_PER_ROW = 6;

export function StickerPicker({
  visible,
  onCancel,
  onPick,
}: Props): React.ReactElement {
  const handlePick = (emoji: string) => {
    selection();
    onPick(emoji);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onCancel}
    >
      <TouchableWithoutFeedback onPress={onCancel}>
        <View style={styles.scrim}>
          <TouchableWithoutFeedback>
            <View style={styles.card}>
              <View style={styles.header}>
                <Text style={styles.title}>STICKERS</Text>
                <TouchableOpacity onPress={onCancel} hitSlop={12}>
                  <Text style={styles.close}>Close</Text>
                </TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={styles.grid}>
                {STICKERS.map((s) => (
                  <TouchableOpacity
                    key={s}
                    onPress={() => handlePick(s)}
                    style={styles.sticker}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${s} sticker`}
                  >
                    <Text style={styles.stickerGlyph}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: COLORS.surfaceElevated,
    borderTopLeftRadius: BORDER_RADIUS.lg,
    borderTopRightRadius: BORDER_RADIUS.lg,
    padding: SPACING.md,
    maxHeight: '70%',
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 13,
    letterSpacing: 2,
    fontWeight: '600',
  },
  close: {
    color: COLORS.accent,
    fontSize: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    justifyContent: 'flex-start',
  },
  sticker: {
    width: `${100 / STICKERS_PER_ROW - 2}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
  },
  stickerGlyph: {
    fontSize: 32,
  },
});
