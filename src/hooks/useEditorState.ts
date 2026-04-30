import { useState, useCallback } from 'react';
import { EditorState, ImageAdjustments } from '../types';
import { DEFAULT_ADJUSTMENTS } from '../constants';

// ─── useEditorState ──────────────────────────────────────────────────────────
// Central state hook for the editor. Manages adjustments, history, and
// preset selection with undo/redo support.

const INITIAL_STATE: EditorState = {
  originalUri:    null,
  editedUri:      null,
  activePresetId: null,
  adjustments:    { ...DEFAULT_ADJUSTMENTS },
  isComparing:    false,
  isDirty:        false,
  history:        [{ ...DEFAULT_ADJUSTMENTS }],
  historyIndex:   0,
};

export function useEditorState() {
  const [state, setState] = useState<EditorState>(INITIAL_STATE);

  // Load a new image — resets all adjustments
  const loadImage = useCallback((uri: string) => {
    setState({
      ...INITIAL_STATE,
      originalUri: uri,
    });
  }, []);

  // Apply a single adjustment value with history tracking. Manual tweaks
  // diverge from any builtin/custom preset, so `activePresetId` is cleared
  // — the editor surfaces this as a "Modified" badge.
  const setAdjustment = useCallback(
    <K extends keyof ImageAdjustments>(key: K, value: ImageAdjustments[K]) => {
      setState((prev) => {
        const next: ImageAdjustments = { ...prev.adjustments, [key]: value };
        // Trim forward history if branching from mid-history
        const truncated = prev.history.slice(0, prev.historyIndex + 1);
        return {
          ...prev,
          adjustments:    next,
          activePresetId: null,
          isDirty:        true,
          history:        [...truncated, next],
          historyIndex:   truncated.length,
        };
      });
    },
    [],
  );

  // Apply a full preset's adjustments
  const applyPreset = useCallback((presetId: string, adjustments: ImageAdjustments) => {
    setState((prev) => {
      const truncated = prev.history.slice(0, prev.historyIndex + 1);
      return {
        ...prev,
        activePresetId: presetId,
        adjustments:    { ...adjustments },
        isDirty:        true,
        history:        [...truncated, { ...adjustments }],
        historyIndex:   truncated.length,
      };
    });
  }, []);

  // Undo — step back in history
  const undo = useCallback(() => {
    setState((prev) => {
      if (prev.historyIndex <= 0) return prev;
      const idx = prev.historyIndex - 1;
      return { ...prev, adjustments: prev.history[idx], historyIndex: idx };
    });
  }, []);

  // Redo — step forward in history
  const redo = useCallback(() => {
    setState((prev) => {
      if (prev.historyIndex >= prev.history.length - 1) return prev;
      const idx = prev.historyIndex + 1;
      return { ...prev, adjustments: prev.history[idx], historyIndex: idx };
    });
  }, []);

  // Reset all adjustments to defaults
  const reset = useCallback(() => {
    setState((prev) => ({
      ...prev,
      adjustments:    { ...DEFAULT_ADJUSTMENTS },
      activePresetId: null,
      isDirty:        false,
      history:        [{ ...DEFAULT_ADJUSTMENTS }],
      historyIndex:   0,
    }));
  }, []);

  // Toggle before/after comparison view
  const toggleCompare = useCallback(() => {
    setState((prev) => ({ ...prev, isComparing: !prev.isComparing }));
  }, []);

  const canUndo = state.historyIndex > 0;
  const canRedo = state.historyIndex < state.history.length - 1;

  return {
    state,
    loadImage,
    setAdjustment,
    applyPreset,
    undo,
    redo,
    reset,
    toggleCompare,
    canUndo,
    canRedo,
  };
}
