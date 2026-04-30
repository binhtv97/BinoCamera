import { FilmPreset } from '../types';

// ─── Built-in Film Presets ───────────────────────────────────────────────────
// Inspired by real analog film stocks. Adjustments map to 10 knobs consumed by
// `buildColorMatrix()` in `src/services/colorMatrix.ts`. Same matrix is reused
// on live preview and full-res capture (R3 invariant).

export const FILM_PRESETS: FilmPreset[] = [
  {
    id: 'none',
    name: 'Original',
    description: 'No adjustments applied',
    thumbnail: '#888888',
    adjustments: { brightness: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, highlights: 0, shadows: 0, fade: 0, grain: 0, vignette: 0 },
  },
  {
    id: 'kodak_portra',
    name: 'Portra 400',
    description: 'Warm, creamy skin tones with gentle contrast',
    thumbnail: '#D4AA7D',
    adjustments: { brightness: 0.05, contrast: 0.9, saturation: 0.85, temperature: 0.15, tint: -0.05, highlights: -0.1, shadows: 0.1, fade: 0.12, grain: 0.18, vignette: 0.2 },
  },
  {
    id: 'kodak_gold',
    name: 'Kodak Gold',
    description: 'Rich golden tones, high contrast summer look',
    thumbnail: '#E8C06A',
    adjustments: { brightness: 0.08, contrast: 1.2, saturation: 1.15, temperature: 0.25, tint: 0.05, highlights: 0.1, shadows: -0.05, fade: 0.08, grain: 0.22, vignette: 0.25 },
  },
  {
    id: 'fuji_superia',
    name: 'Fuji Superia',
    description: 'Cool greens, natural daylight palette',
    thumbnail: '#7DAF8A',
    adjustments: { brightness: 0.02, contrast: 1.05, saturation: 0.95, temperature: -0.1, tint: -0.1, highlights: 0.05, shadows: 0.05, fade: 0.06, grain: 0.15, vignette: 0.15 },
  },
  {
    id: 'fuji_velvia',
    name: 'Velvia 50',
    description: 'Saturated landscape film — vivid greens, deep blues',
    thumbnail: '#5D8B6A',
    adjustments: { brightness: 0.02, contrast: 1.3, saturation: 1.4, temperature: 0.1, tint: -0.1, highlights: -0.05, shadows: -0.15, fade: 0.04, grain: 0.1, vignette: 0.2 },
  },
  {
    id: 'fuji_pro400h',
    name: 'Pro 400H',
    description: 'Cool teals, soft pastel skin — discontinued legend',
    thumbnail: '#A8C4BC',
    adjustments: { brightness: 0.05, contrast: 0.85, saturation: 0.9, temperature: -0.18, tint: -0.15, highlights: 0.1, shadows: 0.1, fade: 0.15, grain: 0.12, vignette: 0.1 },
  },
  {
    id: 'cinestill_50d',
    name: 'CineStill 50D',
    description: 'Daylight cinema — warm naturals, smooth highlights',
    thumbnail: '#D9B58A',
    adjustments: { brightness: 0.05, contrast: 1.05, saturation: 1.0, temperature: 0.12, tint: 0.02, highlights: 0.1, shadows: 0, fade: 0.08, grain: 0.12, vignette: 0.15 },
  },
  {
    id: 'cinestill_800t',
    name: 'CineStill 800T',
    description: 'Tungsten-balanced, cinematic halation glow',
    thumbnail: '#4A6680',
    adjustments: { brightness: 0.05, contrast: 1.1, saturation: 0.9, temperature: -0.2, tint: 0.05, highlights: 0.15, shadows: 0.05, fade: 0.1, grain: 0.35, vignette: 0.3 },
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    description: 'Filmic — cool tones, matte blacks, subtle 35mm grain',
    thumbnail: '#4A5660',
    adjustments: { brightness: 0.02, contrast: 1.12, saturation: 0.82, temperature: -0.1, tint: -0.05, highlights: 0.08, shadows: -0.12, fade: 0.2, grain: 0.1, vignette: 0.3 },
  },
  {
    id: 'ilford_hp5',
    name: 'Ilford HP5',
    description: 'Classic B&W with grain and punchy contrast',
    thumbnail: '#555555',
    adjustments: { brightness: 0, contrast: 1.3, saturation: 0, temperature: 0, tint: 0, highlights: 0.05, shadows: -0.1, fade: 0.05, grain: 0.45, vignette: 0.35 },
  },
  {
    id: 'kodak_trix',
    name: 'Tri-X 400',
    description: 'Iconic 35mm B&W — punchy street look',
    thumbnail: '#3A3A3A',
    adjustments: { brightness: 0.02, contrast: 1.4, saturation: 0, temperature: 0, tint: 0, highlights: 0, shadows: -0.15, fade: 0.02, grain: 0.55, vignette: 0.3 },
  },
  {
    id: 'polaroid_600',
    name: 'Polaroid 600',
    description: 'Instant film — faded, magenta cast, dreamy',
    thumbnail: '#E8C4B4',
    adjustments: { brightness: 0.12, contrast: 0.7, saturation: 0.75, temperature: 0.18, tint: 0.2, highlights: -0.25, shadows: 0.3, fade: 0.45, grain: 0.25, vignette: 0.5 },
  },
  {
    id: 'vintage_70s',
    name: 'Vintage 70s',
    description: 'Faded, warm with heavy vignette',
    thumbnail: '#C4956A',
    adjustments: { brightness: 0.1, contrast: 0.8, saturation: 0.7, temperature: 0.3, tint: 0.1, highlights: -0.2, shadows: 0.2, fade: 0.35, grain: 0.3, vignette: 0.45 },
  },
];
