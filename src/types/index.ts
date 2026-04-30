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
}

// ─── Film Preset ────────────────────────────────────────────────────────────

export interface FilmPreset {
  id: string;
  name: string;
  description: string;
  thumbnail?: string;       // optional preview color swatch hex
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
