// ─── haptics ────────────────────────────────────────────────────────────────
// Thin wrapper around expo-haptics with semantic intents instead of raw
// "light/medium/heavy". One place to tune the haptic vocabulary if we ever
// want to dial intensity up/down or disable per-setting.
//
// All calls are fire-and-forget — never await. Errors are caught silently
// (e.g. iPad without Taptic Engine, simulator). Adding haptics should NEVER
// block a UI interaction.

import * as Haptics from 'expo-haptics';

// Soft tap for UI affirmations — slider commit, preset apply, undo/redo,
// preset cell selection. Subtle enough that high-frequency triggering (every
// slider release) doesn't feel buzzy.
export function tapLight(): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

// Medium tap for primary commits — shutter, save preset, export success.
// Slightly more substantial than tapLight so the user feels something
// "happened" beyond just a UI animation.
export function tapMedium(): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

// Selection click for picker-style interactions — segmented control,
// category tabs, anything where the user is rotating through options.
export function selection(): void {
  Haptics.selectionAsync().catch(() => {});
}

// Success / warning notifications. Use sparingly — these are noticeable.
export function notifySuccess(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => {},
  );
}
export function notifyWarning(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
    () => {},
  );
}
