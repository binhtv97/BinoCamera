import { useState, useCallback } from 'react';
import { EditorHistoryEntry, EditorState, ImageAdjustments } from '../types';
import { DEFAULT_ADJUSTMENTS } from '../constants';
import { ensureAdjustments } from '../services/adjustments-normalizer';

// ─── useEditorState ──────────────────────────────────────────────────────────
// Central state hook for the editor. Manages adjustments, history, and
// preset selection with undo/redo support.
//
// HISTORY MODEL — each step pairs the adjustments snapshot with the
// activePresetId at that moment. Previously history stored only adjustments,
// so undoing back across an "applyPreset" boundary left activePresetId stuck
// on whatever it was at the time of undo (typically null after a slider
// commit), and the title bar would lie — claiming the user had "MODIFIED"
// the editor even though they'd just undone back onto a clean preset.

const INITIAL_ENTRY: EditorHistoryEntry = {
  adjustments: { ...DEFAULT_ADJUSTMENTS },
  activePresetId: null,
};

const INITIAL_STATE: EditorState = {
  originalUri:    null,
  editedUri:      null,
  activePresetId: null,
  adjustments:    { ...DEFAULT_ADJUSTMENTS },
  isComparing:    false,
  isDirty:        false,
  history:        [INITIAL_ENTRY],
  historyIndex:   0,
};

export function useEditorState() {
  const [state, setState] = useState<EditorState>(INITIAL_STATE);

  // Load a new image — resets all adjustments.
  const loadImage = useCallback((uri: string) => {
    setState({
      ...INITIAL_STATE,
      originalUri: uri,
    });
  }, []);

  // Apply a single adjustment value with history tracking. Manual tweaks
  // diverge from any builtin/custom preset, so the history entry records
  // activePresetId=null — the editor surfaces this as a "Modified" badge.
  const setAdjustment = useCallback(
    <K extends keyof ImageAdjustments>(key: K, value: ImageAdjustments[K]) => {
      setState((prev) => {
        const next: ImageAdjustments = { ...prev.adjustments, [key]: value };
        const entry: EditorHistoryEntry = {
          adjustments: next,
          activePresetId: null,
        };
        // Trim forward history if branching from mid-history.
        const truncated = prev.history.slice(0, prev.historyIndex + 1);
        return {
          ...prev,
          adjustments:    next,
          activePresetId: null,
          isDirty:        true,
          history:        [...truncated, entry],
          historyIndex:   truncated.length,
        };
      });
    },
    [],
  );

  // Apply a full preset's adjustments. Routed through the normalizer so a
  // future preset with a malformed shape (e.g. corrupt custom preset that
  // somehow bypassed storage repair) can never poison the editor history.
  // The normalizer is a pure function over an ~30-field object — cheap.
  const applyPreset = useCallback((presetId: string, adjustments: ImageAdjustments) => {
    const safe = ensureAdjustments(adjustments, `applyPreset(${presetId})`);
    setState((prev) => {
      const entry: EditorHistoryEntry = {
        adjustments: safe,
        activePresetId: presetId,
      };
      const truncated = prev.history.slice(0, prev.historyIndex + 1);
      return {
        ...prev,
        activePresetId: presetId,
        adjustments:    safe,
        isDirty:        true,
        history:        [...truncated, entry],
        historyIndex:   truncated.length,
      };
    });
  }, []);

  // Undo — step back in history. Restores BOTH adjustments AND activePresetId
  // from the previous entry; isDirty mirrors whether we're past the initial
  // (index 0) state so canSavePreset doesn't enable on a default-only canvas.
  const undo = useCallback(() => {
    setState((prev) => {
      if (prev.historyIndex <= 0) return prev;
      const idx = prev.historyIndex - 1;
      const entry = prev.history[idx];
      return {
        ...prev,
        adjustments:    entry.adjustments,
        activePresetId: entry.activePresetId,
        isDirty:        idx > 0,
        historyIndex:   idx,
      };
    });
  }, []);

  // Redo — step forward in history. Mirror of undo.
  const redo = useCallback(() => {
    setState((prev) => {
      if (prev.historyIndex >= prev.history.length - 1) return prev;
      const idx = prev.historyIndex + 1;
      const entry = prev.history[idx];
      return {
        ...prev,
        adjustments:    entry.adjustments,
        activePresetId: entry.activePresetId,
        isDirty:        idx > 0,
        historyIndex:   idx,
      };
    });
  }, []);

  // Reset all adjustments to defaults. Wipes history — Reset is documented
  // as a hard re-baseline, not an undoable step.
  const reset = useCallback(() => {
    setState((prev) => ({
      ...prev,
      adjustments:    { ...DEFAULT_ADJUSTMENTS },
      activePresetId: null,
      isDirty:        false,
      history:        [{ ...INITIAL_ENTRY, adjustments: { ...DEFAULT_ADJUSTMENTS } }],
      historyIndex:   0,
    }));
  }, []);

  // Toggle before/after comparison view.
  const toggleCompare = useCallback(() => {
    setState((prev) => ({ ...prev, isComparing: !prev.isComparing }));
  }, []);

  // Mark the editor as "settled into" the just-saved custom preset. Used
  // after Save-as-preset so the title bar shows the new preset name instead
  // of "MODIFIED". The current adjustments are bound to the preset id without
  // mutating values — this writes one new history entry pointing at the same
  // adjustments but with activePresetId set.
  const markActivePreset = useCallback((presetId: string) => {
    setState((prev) => {
      // No-op if already aligned.
      if (prev.activePresetId === presetId) return prev;
      const entry: EditorHistoryEntry = {
        adjustments: prev.adjustments,
        activePresetId: presetId,
      };
      const truncated = prev.history.slice(0, prev.historyIndex + 1);
      return {
        ...prev,
        activePresetId: presetId,
        history:        [...truncated, entry],
        historyIndex:   truncated.length,
      };
    });
  }, []);

  const canUndo = state.historyIndex > 0;
  const canRedo = state.historyIndex < state.history.length - 1;

  return {
    state,
    loadImage,
    setAdjustment,
    applyPreset,
    markActivePreset,
    undo,
    redo,
    reset,
    toggleCompare,
    canUndo,
    canRedo,
  };
}
