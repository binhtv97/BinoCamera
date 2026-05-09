// ─── Core Image Adjustment Types ───────────────────────────────────────────

export interface ImageAdjustments {
  brightness: number;      // -1.0 to 1.0
  contrast: number;        // 0.0 to 2.0
  saturation: number;      // 0.0 to 2.0
  temperature: number;     // -1.0 to 1.0 (warm/cool)
  tint: number;            // -1.0 to 1.0 (green/magenta)
  highlights: number;      // -1.0 to 1.0
  shadows: number;         // -1.0 to 1.0
  fade: number;            // 0.0 to 1.0 (matte effect)
  grain: number;           // 0.0 to 1.0
  vignette: number;        // 0.0 to 1.0

  // ─── v1.3 — Split Toning ──────────────────────────────────────────────────
  // All optional with sensible defaults; presets that don't set them get the
  // identity (no toning).
  splitToneShadowHue?: number;       // 0..360 degrees
  splitToneShadowSat?: number;       // 0..1
  splitToneHighlightHue?: number;    // 0..360 degrees
  splitToneHighlightSat?: number;    // 0..1

  // ─── v1.3 — HSL per-band ──────────────────────────────────────────────────
  // 8 color bands × 3 channels. Each value in -1..1. Identity = 0 across the
  // board. Bands are: red, orange, yellow, green, aqua, blue, purple, magenta
  // (Lightroom convention).
  hslHueShifts?: number[];           // length 8, each -1..1 mapped to ±60° hue rotation
  hslSaturations?: number[];         // length 8, each -1..1 mapped to 0..2 sat multiplier
  hslLuminances?: number[];          // length 8, each -1..1 mapped to ±0.3 luminance offset

  // ─── v1.3 — Tone Curve ────────────────────────────────────────────────────
  // 4 anchor points; each is { input, output } in 0..1. Cubic-spline
  // interpolation. Identity = [{0,0}, {0.33,0.33}, {0.66,0.66}, {1,1}].
  toneCurve?: Array<{ input: number; output: number }>;
}

// ─── Film Preset ────────────────────────────────────────────────────────────

export type PresetCategory = 'classic' | 'bw' | 'cinema' | 'vintage' | 'pro';

export interface FilmPreset {
  id: string;
  name: string;
  description: string;
  thumbnail?: string;       // optional preview color swatch hex
  category: PresetCategory;
  adjustments: ImageAdjustments;
}

// ─── App State ──────────────────────────────────────────────────────────────

export interface EditorState {
  originalUri: string | null;
  editedUri: string | null;
  activePresetId: string | null;
  adjustments: ImageAdjustments;
  isComparing: boolean;
  isDirty: boolean;
  history: ImageAdjustments[];
  historyIndex: number;
}

// ─── Navigation ─────────────────────────────────────────────────────────────

export type RootStackParamList = {
  Home: undefined;
  // Production camera capture screen — UX wireframes states 1/2/3 (P1).
  Camera: undefined;
  Editor: { imageUri: string };
  // v1.1: full settings sheet (review mode, jpeg q, exif mode, favorites).
  Settings: undefined;
  // Dev-only spike harness (camera-spike-screen.tsx). Registered in App.tsx
  // but no Home UI affordance — reach it via debug deep link / temp button.
  CameraSpike: undefined;
};

// ─── Export Options ──────────────────────────────────────────────────────────

export interface ExportOptions {
  quality: number;   // 0.0 to 1.0
  format: 'jpeg' | 'png';
}
