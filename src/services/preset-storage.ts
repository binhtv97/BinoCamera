// ─── preset-storage ──────────────────────────────────────────────────────────
// AsyncStorage CRUD for v1.1 preset persistence:
//   - favorites: array of preset IDs (builtin or custom)
//   - customPresets: full FilmPreset records authored by the user
//
// Schema validation: identity check on the preset envelope (id/name/desc/
// category) + delegated normalization of `adjustments` via
// `adjustments-normalizer.ts` (single source of truth — see that file). On
// read, malformed envelopes drop; malformed adjustments are REPAIRED in
// place (preserving the preset's name/id), and __DEV__ logs which fields
// were repaired. Prior to the normalizer, the validator only checked the
// 10 legacy scalar fields and silently let v1.3 fields (toneCurve / HSL /
// split-tone) through with arbitrary shapes — those got swallowed by
// inline `vec4Curve`/`pad8` fallbacks downstream with zero observability.
//
// Storage keys:
//   binocamera/favorites        JSON string array
//   binocamera/custom-presets   JSON FilmPreset array

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FilmPreset, PresetCategory } from '../types';
import { normalizeAdjustments } from './adjustments-normalizer';

const KEY_FAVORITES = 'binocamera/favorites';
const KEY_CUSTOM_PRESETS = 'binocamera/custom-presets';

const VALID_CATEGORIES: ReadonlyArray<PresetCategory> = [
  'classic', 'bw', 'cinema', 'vintage', 'pro',
];

/**
 * Validate the preset envelope only (id/name/description/category). The
 * `adjustments` field is delegated to `normalizeAdjustments` which never
 * rejects — it repairs.
 */
function isValidPresetEnvelope(p: unknown): p is Record<string, unknown> {
  if (p == null || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    o.id.length > 0 &&
    typeof o.name === 'string' &&
    typeof o.description === 'string'
  );
}

/**
 * Coerce a raw stored object into a FilmPreset by:
 *   1. asserting the envelope is well-formed (returns null otherwise so the
 *      caller can drop it),
 *   2. running `adjustments` through the normalizer to repair v1.3 shape
 *      corruption,
 *   3. clamping `category` to the known enum (defaults to 'classic').
 */
function repairPreset(raw: unknown): FilmPreset | null {
  if (!isValidPresetEnvelope(raw)) return null;
  const o = raw as Record<string, unknown>;
  const category = VALID_CATEGORIES.includes(o.category as PresetCategory)
    ? (o.category as PresetCategory)
    : 'classic';
  const { adjustments, repaired } = normalizeAdjustments(o.adjustments);
  if (__DEV__ && repaired.length > 0) {
    // eslint-disable-next-line no-console
    console.warn(
      `[preset-storage] repaired preset "${o.id}":`,
      repaired,
    );
  }
  return {
    id: o.id as string,
    name: o.name as string,
    description: o.description as string,
    thumbnail: typeof o.thumbnail === 'string' ? o.thumbnail : undefined,
    category,
    adjustments,
  };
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
    // Repair malformed adjustments in place rather than dropping the whole
    // preset — preserves the user's named slot even if a single field was
    // corrupted (e.g. partial v1.3 → v1.2 → v1.3 migration).
    const repaired: FilmPreset[] = [];
    for (const r of parsed) {
      const fp = repairPreset(r);
      if (fp != null) repaired.push(fp);
    }
    return repaired;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[preset-storage] loadCustomPresets failed:', e);
    return [];
  }
}

export async function saveCustomPreset(preset: FilmPreset): Promise<void> {
  if (!isValidPresetEnvelope(preset)) {
    throw new Error('Invalid preset: missing id/name/description');
  }
  // Normalize before persisting so we never write a corrupted shape — the
  // normalizer is cheap and gives us a single chokepoint for the invariant.
  const normalized: FilmPreset = {
    ...preset,
    adjustments: normalizeAdjustments(preset.adjustments).adjustments,
  };
  const existing = await loadCustomPresets();
  // Replace if id already exists; otherwise append.
  const next = existing.filter((p) => p.id !== normalized.id);
  next.push(normalized);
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
