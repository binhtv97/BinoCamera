// ─── text-input-dialog ─────────────────────────────────────────────────────
// Modal for adding/editing a text layer in the collage editor.
//
//   • TextInput for the string (1-line for v1)
//   • 6 color swatches
//   • 3 font-size chips: S / M / L (24 / 36 / 56 pt)
//   • 3 alignment chips: ← / ↔ / →
//   • Cancel / Add (or Update) buttons
//
// Composes pure-text input → onSubmit(payload). The caller (CollageScreen)
// hooks this to `addTextLayer` or `updateTextLayer` based on whether an
// existing layer id was provided.

import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { tapLight, selection } from '../../services/haptics';

export type TextAlign = 'left' | 'center' | 'right';

export interface TextLayerPayload {
  text: string;
  color: string;
  fontSize: number;
  align: TextAlign;
}

interface Props {
  visible: boolean;
  /** Pre-fill values when editing an existing layer (null = add new). */
  initial?: TextLayerPayload | null;
  onCancel: () => void;
  onSubmit: (payload: TextLayerPayload) => void;
}

const TEXT_COLORS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '#FFFFFF', label: 'White' },
  { value: '#0A0A0A', label: 'Black' },
  { value: '#C9A96E', label: 'Amber' },
  { value: '#C96E6E', label: 'Red'   },
  { value: '#6EAF8A', label: 'Green' },
  { value: '#7AA9D9', label: 'Blue'  },
];

const FONT_SIZES: ReadonlyArray<{ value: number; label: string }> = [
  { value: 24, label: 'S' },
  { value: 36, label: 'M' },
  { value: 56, label: 'L' },
];

const ALIGNMENTS: ReadonlyArray<{ value: TextAlign; glyph: string }> = [
  { value: 'left',   glyph: '⇤' },
  { value: 'center', glyph: '⇔' },
  { value: 'right',  glyph: '⇥' },
];

const MAX_LEN = 60;

export function TextInputDialog({
  visible,
  initial,
  onCancel,
  onSubmit,
}: Props): React.ReactElement {
  const [text, setText] = useState(initial?.text ?? '');
  const [color, setColor] = useState(initial?.color ?? TEXT_COLORS[0].value);
  const [fontSize, setFontSize] = useState(initial?.fontSize ?? 36);
  const [align, setAlign] = useState<TextAlign>(initial?.align ?? 'center');
  const inputRef = useRef<TextInput>(null);

  // Reset state whenever dialog reopens with new initial values.
  useEffect(() => {
    if (!visible) return;
    setText(initial?.text ?? '');
    setColor(initial?.color ?? TEXT_COLORS[0].value);
    setFontSize(initial?.fontSize ?? 36);
    setAlign(initial?.align ?? 'center');
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [visible, initial]);

  const canSubmit = text.trim().length > 0;
  const isEdit = initial != null;

  const handleSubmit = () => {
    if (!canSubmit) return;
    tapLight();
    onSubmit({ text: text.trim(), color, fontSize, align });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <TouchableWithoutFeedback onPress={onCancel}>
        <View style={styles.scrim}>
          <TouchableWithoutFeedback>
            <View style={styles.card}>
              <Text style={styles.title}>
                {isEdit ? 'Edit text' : 'Add text'}
              </Text>

              <TextInput
                ref={inputRef}
                value={text}
                onChangeText={setText}
                placeholder="Type something…"
                placeholderTextColor={COLORS.textMuted}
                style={[styles.input, { color }]}
                maxLength={MAX_LEN}
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
                autoCorrect={false}
              />

              {/* Color swatches */}
              <Text style={styles.sectionLabel}>Color</Text>
              <View style={styles.row}>
                {TEXT_COLORS.map((c) => (
                  <TouchableOpacity
                    key={c.value}
                    onPress={() => { selection(); setColor(c.value); }}
                    style={[
                      styles.swatch,
                      { backgroundColor: c.value },
                      color === c.value && styles.swatchActive,
                    ]}
                    accessibilityLabel={`${c.label} color`}
                    accessibilityState={{ selected: color === c.value }}
                  />
                ))}
              </View>

              {/* Font size chips */}
              <Text style={styles.sectionLabel}>Size</Text>
              <View style={styles.row}>
                {FONT_SIZES.map((s) => (
                  <TouchableOpacity
                    key={s.value}
                    onPress={() => { selection(); setFontSize(s.value); }}
                    style={[
                      styles.sizeChip,
                      fontSize === s.value && styles.sizeChipActive,
                    ]}
                    accessibilityLabel={`Size ${s.label}`}
                    accessibilityState={{ selected: fontSize === s.value }}
                  >
                    <Text
                      style={[
                        styles.sizeChipText,
                        fontSize === s.value && styles.sizeChipTextActive,
                      ]}
                    >
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Alignment chips */}
              <Text style={styles.sectionLabel}>Alignment</Text>
              <View style={styles.row}>
                {ALIGNMENTS.map((a) => (
                  <TouchableOpacity
                    key={a.value}
                    onPress={() => { selection(); setAlign(a.value); }}
                    style={[
                      styles.sizeChip,
                      align === a.value && styles.sizeChipActive,
                    ]}
                    accessibilityLabel={`Align ${a.value}`}
                    accessibilityState={{ selected: align === a.value }}
                  >
                    <Text
                      style={[
                        styles.sizeChipText,
                        align === a.value && styles.sizeChipTextActive,
                      ]}
                    >
                      {a.glyph}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Actions */}
              <View style={styles.actions}>
                <TouchableOpacity
                  onPress={onCancel}
                  style={[styles.btn, styles.btnSecondary]}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                >
                  <Text style={styles.btnSecondaryText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleSubmit}
                  disabled={!canSubmit}
                  style={[
                    styles.btn,
                    styles.btnPrimary,
                    !canSubmit && styles.btnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={isEdit ? 'Update text' : 'Add text'}
                  accessibilityState={{ disabled: !canSubmit }}
                >
                  <Text style={styles.btnPrimaryText}>
                    {isEdit ? 'Update' : 'Add'}
                  </Text>
                </TouchableOpacity>
              </View>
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
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  card: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: SPACING.xs,
  },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: 16,
    minHeight: 48,
  },
  sectionLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginTop: SPACING.xs,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: 2,
    borderColor: COLORS.border,
  },
  swatchActive: {
    borderColor: COLORS.accent,
  },
  sizeChip: {
    minWidth: 48,
    height: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeChipActive: {
    borderColor: COLORS.accent,
    backgroundColor: 'rgba(201,169,110,0.12)',
  },
  sizeChipText: {
    color: COLORS.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  sizeChipTextActive: {
    color: COLORS.accent,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.md,
  },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: BORDER_RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: {
    backgroundColor: COLORS.accent,
  },
  btnPrimaryText: {
    color: COLORS.background,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  btnSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  btnSecondaryText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  btnDisabled: {
    opacity: 0.4,
  },
});
