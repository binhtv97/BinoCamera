// ─── use-presets ─────────────────────────────────────────────────────────────
// v1.1 preset state — combines builtin FILM_PRESETS with user customs and
// user favorites, both persisted via AsyncStorage (preset-storage.ts).
//
// v1.1 user-facing scope = FAVORITES ONLY. The custom-preset CRUD methods
// are exposed for v1.2 when the Editor sliders ship and let users author new
// presets. v1.1 callers should not invoke saveCustom / deleteCustom — there
// is no UI affordance for "create from scratch" yet.
//
// SINGLETON via React Context — `<PresetsProvider>` (wired in App.tsx) owns
// the single source-of-truth state. All callers go through `usePresets()`
// which reads from context. Previously every caller mounted its own state +
// AsyncStorage load, so saving a custom preset in the Editor never appeared
// in the Camera's preset strip until the app was restarted (camera-screen
// stayed mounted under the Editor/Settings modals, so its hook instance
// kept its stale `customPresets` state). Going singleton fixes that.

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { FILM_PRESETS } from '../constants/presets';
import {
  loadFavorites,
  saveFavorites,
  loadCustomPresets,
  saveCustomPreset,
  deleteCustomPreset,
} from '../services/preset-storage';
import type { FilmPreset } from '../types';

// NOTE: schema migration for older stored presets (missing v1.3 split-tone /
// HSL / tone-curve fields) used to live here as `hydratePreset`. It's been
// moved to `preset-storage.repairPreset` which now uses the shared
// `adjustments-normalizer` — so storage is the single chokepoint for the
// shape invariant. Consumers of `loadCustomPresets()` get fully-shaped
// FilmPreset records, no further hydration needed.

export interface UsePresets {
  /** Builtins first, then customs. */
  presets: FilmPreset[];
  /** Subset of `presets` whose IDs are in `favorites`. */
  favoritePresets: FilmPreset[];
  /** Array of favorited preset IDs. */
  favorites: string[];
  /** Initial-load complete (favorites + customs both resolved). */
  isReady: boolean;

  toggleFavorite: (presetId: string) => void;
  isFavorite: (presetId: string) => boolean;
  isCustom: (presetId: string) => boolean;

  // v1.2 surface (no v1.1 UI affordance).
  saveCustom: (preset: FilmPreset) => Promise<void>;
  deleteCustom: (presetId: string) => Promise<void>;
}

// ── Internal hook: actual state + IO. Called exactly once, inside Provider. ──
function usePresetsState(): UsePresets {
  const [customPresets, setCustomPresets] = useState<FilmPreset[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isReady, setIsReady] = useState(false);

  // Initial load — favorites + customs in parallel.
  useEffect(() => {
    let cancelled = false;
    Promise.all([loadFavorites(), loadCustomPresets()])
      .then(([favs, customs]) => {
        if (cancelled) return;
        setFavorites(favs);
        setCustomPresets(customs);
        setIsReady(true);
      })
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.warn('[usePresets] initial load failed, using empty state:', e);
        setIsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Memoise derived arrays so callers' downstream useMemo cache hits.
  // Previously these allocated a fresh array each render which defeated
  // every consumer's memoization (camera-screen.filteredPresets etc.).
  const presets = useMemo<FilmPreset[]>(
    () => [...FILM_PRESETS, ...customPresets],
    [customPresets],
  );

  const favoritePresets = useMemo<FilmPreset[]>(
    () => presets.filter((p) => favorites.includes(p.id)),
    [presets, favorites],
  );

  const isFavorite = useCallback(
    (presetId: string) => favorites.includes(presetId),
    [favorites],
  );

  const isCustom = useCallback(
    (presetId: string) => customPresets.some((p) => p.id === presetId),
    [customPresets],
  );

  const toggleFavorite = useCallback((presetId: string) => {
    setFavorites((current) => {
      const next = current.includes(presetId)
        ? current.filter((id) => id !== presetId)
        : [...current, presetId];
      // Fire-and-forget persistence; errors logged inside saveFavorites.
      void saveFavorites(next);
      return next;
    });
  }, []);

  const saveCustom = useCallback(async (preset: FilmPreset) => {
    await saveCustomPreset(preset);
    const refreshed = await loadCustomPresets();
    setCustomPresets(refreshed);
  }, []);

  const deleteCustom = useCallback(async (presetId: string) => {
    await deleteCustomPreset(presetId);
    setCustomPresets((current) => current.filter((p) => p.id !== presetId));
    // If the deleted preset was favorited, drop it from favorites too.
    setFavorites((current) => {
      if (!current.includes(presetId)) return current;
      const next = current.filter((id) => id !== presetId);
      void saveFavorites(next);
      return next;
    });
  }, []);

  // Memoise the whole context value so context consumers only re-run effects
  // when an actual field changes (not every state set).
  return useMemo<UsePresets>(
    () => ({
      presets,
      favoritePresets,
      favorites,
      isReady,
      toggleFavorite,
      isFavorite,
      isCustom,
      saveCustom,
      deleteCustom,
    }),
    [
      presets,
      favoritePresets,
      favorites,
      isReady,
      toggleFavorite,
      isFavorite,
      isCustom,
      saveCustom,
      deleteCustom,
    ],
  );
}

// ── Context plumbing ────────────────────────────────────────────────────────

const PresetsContext = createContext<UsePresets | null>(null);

export function PresetsProvider({
  children,
}: {
  children: ReactNode;
}): React.ReactElement {
  const value = usePresetsState();
  // Use React.createElement directly so this file stays .ts (no JSX), keeping
  // existing `from '../hooks/use-presets'` import paths and tsconfig untouched.
  return React.createElement(
    PresetsContext.Provider,
    { value },
    children,
  );
}

export function usePresets(): UsePresets {
  const ctx = useContext(PresetsContext);
  if (ctx == null) {
    throw new Error(
      'usePresets must be used inside <PresetsProvider> (see App.tsx).',
    );
  }
  return ctx;
}
