// ─── preset-storage ──────────────────────────────────────────────────────────
// AsyncStorage CRUD for v1.1 preset persistence:
//   - favorites: array of preset IDs (builtin or custom)
//   - customPresets: full FilmPreset records authored by the user
//
// Schema validation runs on every write — guards against corrupted writes
// from a future mismatched build. On read, malformed entries are silently
// dropped (not the whole list — only the offender).
//
// Storage keys:
//   binocamera/favorites        JSON string array
//   binocamera/custom-presets   JSON FilmPreset array
//
// The custom-presets API is exposed for v1.2 when Editor sliders ship. v1.1
// only invokes loadFavorites / saveFavorites; saveCustomPreset is a stub the
// Editor can plug into.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FilmPreset, ImageAdjustments } from '../types';

const KEY_FAVORITES = 'binocamera/favorites';
const KEY_CUSTOM_PRESETS = 'binocamera/custom-presets';

// All 10 adjustment fields a valid FilmPreset must carry.
const ADJUSTMENT_KEYS: (keyof ImageAdjustments)[] = [
  'brightness',
  'contrast',
  'saturation',
  'temperature',
  'tint',
  'highlights',
  'shadows',
  'fade',
  'grain',
  'vignette',
];

function isValidAdjustments(a: unknown): a is ImageAdjustments {
  if (a == null || typeof a !== 'object') return false;
  const o = a as Record<string, unknown>;
  return ADJUSTMENT_KEYS.every((k) => typeof o[k] === 'number');
}

function isValidPreset(p: unknown): p is FilmPreset {
  if (p == null || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    o.id.length > 0 &&
    typeof o.name === 'string' &&
    typeof o.description === 'string' &&
    isValidAdjustments(o.adjustments)
  );
}

// ── Favorites ───────────────────────────────────────────────────────────────

export async function loadFavorites(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_FAVORITES);
    if (raw == null) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && x.length > 0);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[preset-storage] loadFavorites failed:', e);
    return [];
  }
}

export async function saveFavorites(ids: string[]): Promise<void> {
  try {
    const clean = ids.filter((x) => typeof x === 'string' && x.length > 0);
    await AsyncStorage.setItem(KEY_FAVORITES, JSON.stringify(clean));
  } catch (e) {
    // Retry once.
    try {
      await AsyncStorage.setItem(KEY_FAVORITES, JSON.stringify(ids));
    } catch (retryErr) {
      // eslint-disable-next-line no-console
      console.warn('[preset-storage] saveFavorites failed after retry:', retryErr);
      throw retryErr;
    }
  }
}

// ── Custom Presets ──────────────────────────────────────────────────────────

export async function loadCustomPresets(): Promise<FilmPreset[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CUSTOM_PRESETS);
    if (raw == null) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidPreset);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[preset-storage] loadCustomPresets failed:', e);
    return [];
  }
}

export async function saveCustomPreset(preset: FilmPreset): Promise<void> {
  if (!isValidPreset(preset)) {
    throw new Error('Invalid preset: missing required fields or adjustments');
  }
  const existing = await loadCustomPresets();
  // Replace if id already exists; otherwise append.
  const next = existing.filter((p) => p.id !== preset.id);
  next.push(preset);
  await persistCustomList(next);
}

export async function deleteCustomPreset(id: string): Promise<void> {
  const existing = await loadCustomPresets();
  const next = existing.filter((p) => p.id !== id);
  await persistCustomList(next);
}

async function persistCustomList(list: FilmPreset[]): Promise<void> {
  const payload = JSON.stringify(list);
  try {
    await AsyncStorage.setItem(KEY_CUSTOM_PRESETS, payload);
  } catch (e) {
    try {
      await AsyncStorage.setItem(KEY_CUSTOM_PRESETS, payload);
    } catch (retryErr) {
      // eslint-disable-next-line no-console
      console.warn('[preset-storage] persistCustomList failed after retry:', retryErr);
      throw retryErr;
    }
  }
}
