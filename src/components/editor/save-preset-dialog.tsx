// ─── save-preset-dialog ─────────────────────────────────────────────────────
// Modal overlay for naming + persisting a custom film preset built from the
// editor's current adjustments. Wires to v1.1's usePresets().saveCustom()
// API which has been waiting for this UI affordance.
//
// Validation: 1..24 chars, uppercase letters / digits / spaces only (after
// uppercasing user input). Save is disabled until at least 1 char.
//
// On success: dismiss + emit toast text via onSaved(name) so host can show
// a 2s success toast. On failure: keep dialog open + surface inline error.

import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { ImageAdjustments, FilmPreset } from '../../types';
import { COLORS, TIMING } from '../../constants/theme';
import { useReduceMotion } from '../../hooks/use-reduce-motion';
import { dialogStyles as s } from './save-preset-dialog-styles';

const MAX_LEN = 24;

interface Props {
  visible: boolean;
  adjustments: ImageAdjustments;
  onCancel: () => void;
  onSave: (preset: FilmPreset) => Promise<void>;
  onSaved: (name: string) => void;
}

function sanitizeName(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .slice(0, MAX_LEN);
}

function buildPresetId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `custom_${Date.now()}_${slug || 'preset'}`;
}

export function SavePresetDialog({
  visible,
  adjustments,
  onCancel,
  onSave,
  onSaved,
}: Props): React.ReactElement {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const reduceMotion = useReduceMotion();
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setName('');
      setError(null);
      setIsSaving(false);
      opacity.value = reduceMotion
        ? 1
        : withTiming(1, { duration: TIMING.fast });
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
    opacity.value = reduceMotion
      ? 0
      : withTiming(0, { duration: TIMING.fast });
    return undefined;
  }, [visible, reduceMotion, opacity]);

  const handleChange = (raw: string) => {
    setName(sanitizeName(raw));
    if (error) setError(null);
  };

  const trimmed = name.trim();
  const canSave = trimmed.length >= 1 && !isSaving;

  const handleSave = async () => {
    if (!canSave) return;
    setIsSaving(true);
    setError(null);
    try {
      const preset: FilmPreset = {
        id: buildPresetId(trimmed),
        name: trimmed,
        description: 'Custom user preset',
        thumbnail: COLORS.accent,
        category: 'classic',
        adjustments: { ...adjustments },
      };
      await onSave(preset);
      onSaved(preset.name);
    } catch (e) {
      setIsSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save preset.');
    }
  };

  const overlayStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onCancel}
    >
      <Animated.View style={[s.scrim, overlayStyle]}>
        <TouchableWithoutFeedback onPress={onCancel}>
          <View style={s.scrimHit} />
        </TouchableWithoutFeedback>
        <View style={s.card}>
          <Text style={s.title}>Save as preset</Text>
          <Text style={s.body}>
            Save current adjustments as a custom preset for use on the camera.
          </Text>
          <TextInput
            ref={inputRef}
            value={name}
            onChangeText={handleChange}
            placeholder="MY PRESET"
            placeholderTextColor={COLORS.textMuted}
            style={s.input}
            maxLength={MAX_LEN}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={handleSave}
            accessibilityLabel="Preset name"
          />
          {error != null && <Text style={s.error}>{error}</Text>}
          <View style={s.actions}>
            <TouchableOpacity
              onPress={onCancel}
              style={[s.btn, s.btnSecondary]}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={s.btnSecondaryText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSave}
              disabled={!canSave}
              style={[s.btn, s.btnPrimary, !canSave && s.btnDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Save preset"
              accessibilityState={{ disabled: !canSave }}
            >
              <Text style={s.btnPrimaryText}>
                {isSaving ? 'Saving…' : 'Save'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}
