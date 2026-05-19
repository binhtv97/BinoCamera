// ─── error-boundary ─────────────────────────────────────────────────────────
// Class-component error boundary. Catches render-phase errors from descendants
// (e.g. SkSL compile failure inside `SkiaImageRenderer.useColorFilterPaint`,
// Skia.Image.MakeImageFromEncoded throwing on a malformed file, or any other
// React render-tree throw) and shows a recoverable fallback instead of the
// red-screen / blank-white-screen the user would otherwise see.
//
// Scope: wrap the Camera and Editor screens individually so a crash in one
// doesn't poison the rest of the app — the user can always navigate back
// to Home and try again.
//
// NOTE: error boundaries do NOT catch async errors (Promise rejections),
// event-handler errors, or worklet errors. Those still have their own
// try/catch + console.warn handling in the hooks.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, SPACING, BORDER_RADIUS } from '../../constants/theme';

interface Props {
  /** Human-readable label, shown in the fallback ("Editor", "Camera", ...). */
  scope: string;
  /** Optional fallback override. If absent, a default Retry card is shown. */
  fallback?: (err: Error, reset: () => void) => React.ReactNode;
  /** Called when the boundary resets (user tapped Retry). */
  onReset?: () => void;
  children: React.ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.warn(
      `[ErrorBoundary:${this.props.scope}] caught:`,
      error.message,
      info.componentStack,
    );
  }

  reset = () => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (error == null) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);
    return (
      <View style={styles.root}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.scope}>in {this.props.scope}</Text>
        <Text style={styles.message} numberOfLines={4}>
          {error.message || String(error)}
        </Text>
        <TouchableOpacity
          style={styles.button}
          onPress={this.reset}
          accessibilityRole="button"
          accessibilityLabel="Retry"
        >
          <Text style={styles.buttonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: SPACING.xs,
  },
  scope: {
    color: COLORS.textMuted,
    fontSize: 12,
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: SPACING.lg,
  },
  message: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: SPACING.xl,
    maxWidth: 320,
  },
  button: {
    backgroundColor: COLORS.accent,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    borderRadius: BORDER_RADIUS.full,
  },
  buttonText: {
    color: COLORS.background,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1,
  },
});
