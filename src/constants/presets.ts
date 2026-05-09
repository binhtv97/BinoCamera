import { FilmPreset } from '../types';
import { CLASSIC_PRESETS } from './presets-classic';
import { PRO_PRESETS } from './presets-pro';

// ─── Built-in Film Presets (barrel) ─────────────────────────────────────────
// Source of truth for `FILM_PRESETS` consumed by `usePresets()` and
// `useCameraFilter()`. The merged array preserves `[...CLASSIC, ...PRO]`
// order so existing index-based fallbacks (e.g. `FILM_PRESETS[1]` in
// `use-camera-filter.ts`) keep resolving to `kodak_portra`.

export const FILM_PRESETS: FilmPreset[] = [
  ...CLASSIC_PRESETS,
  ...PRO_PRESETS,
];

if (__DEV__) {
  const seen = new Set<string>();
  for (const p of FILM_PRESETS) {
    if (seen.has(p.id)) {
      // eslint-disable-next-line no-console
      console.warn(`[presets] duplicate preset id: ${p.id}`);
    }
    seen.add(p.id);
  }
}
