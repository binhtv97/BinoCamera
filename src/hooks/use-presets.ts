// ─── use-presets ─────────────────────────────────────────────────────────────
// v1.1 preset state — combines builtin FILM_PRESETS with user customs and
// user favorites, both persisted via AsyncStorage (preset-storage.ts).
//
// v1.1 user-facing scope = FAVORITES ONLY. The custom-preset CRUD methods
// are exposed for v1.2 when the Editor sliders ship and let users author new
// presets. v1.1 callers should not invoke saveCustom / deleteCustom — there
// is no UI affordance for "create from scratch" yet.

import { useCallback, useEffect, useState } from 'react';
import { FILM_PRESETS } from '../constants/presets';
import { DEFAULT_ADJUSTMENTS } from '../constants/defaults';
import {
  loadFavorites,
  saveFavorites,
  loadCustomPresets,
  saveCustomPreset,
  deleteCustomPreset,
} from '../services/preset-storage';
import type { FilmPreset } from '../types';

// v1.3 — schema migration for previously-stored custom presets that pre-date
// Split Toning / HSL / Tone Curve fields. Spread defaults under the stored
// adjustments so missing fields hydrate to identity.
function hydratePreset(p: FilmPreset): FilmPreset {
  return {
    ...p,
    category: p.category ?? 'classic',
    adjustments: { ...DEFAULT_ADJUSTMENTS, ...p.adjustments },
  };
}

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

export function usePresets(): UsePresets {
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
        setCustomPresets(customs.map(hydratePreset));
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

  const presets: FilmPreset[] = [...FILM_PRESETS, ...customPresets];

  const isFavorite = useCallback(
    (presetId: string) => favorites.includes(presetId),
    [favorites],
  );

  const isCustom = useCallback(
    (presetId: string) => customPresets.some((p) => p.id === presetId),
    [customPresets],
  );

  const favoritePresets = presets.filter((p) => favorites.includes(p.id));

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
    setCustomPresets(refreshed.map(hydratePreset));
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

  return {
    presets,
    favoritePresets,
    favorites,
    isReady,
    toggleFavorite,
    isFavorite,
    isCustom,
    saveCustom,
    deleteCustom,
  };
}
