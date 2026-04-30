// ─── icon-paths ─────────────────────────────────────────────────────────────
// SVG path-data strings for chrome glyphs, rendered via Skia <Path> inside
// <SkiaIcon>. Per UX wireframes rev 2026-04-30 (icon strategy section), all
// primary chrome glyphs ship as Skia paths — zero new dep, vector-crisp.
//
// Coordinate system: 24x24 viewBox. Each glyph is centered, designed for a
// 1.5–2 pt stroke. The <SkiaIcon> component scales paths uniformly to a
// requested size and applies stroke colour/width.
//
// P4 expanded: Flash off/auto/on, FlipCamera, Grid, Lock, ImagePlaceholder.
// Paths are hand-tuned 24x24 line art — match SF-Symbols-ish camera glyphs.

export const ICON_VIEWBOX = 24;

export const IconPath = {
  // ── Close ───────────────────────────────────────────────────────────────
  // Diagonal cross within a 24x24 box. Two strokes via "moveto/lineto".
  // Visual: ✕ — used for State 2 top-left and State 3 top-bar close.
  Close: 'M6 6 L18 18 M18 6 L6 18',

  // ── Flash glyphs ────────────────────────────────────────────────────────
  // Lightning bolt baseline shape (matches SF "bolt"). 3 variants:
  //   FlashOff: bolt with diagonal slash through it
  //   FlashAuto: bolt + small "A" tag at lower-right
  //   FlashOn: solid bolt only
  //
  // Bolt path: M13 2 L4 14 H11 L11 22 L20 10 H13 Z
  // The bolt is intentionally drawn unfilled so stroke="round" gives a
  // crisp outline that reads at 22pt visual size.
  FlashOff: 'M13 2 L4 14 H11 L11 22 L20 10 H13 Z M3 3 L21 21',
  FlashAuto: 'M13 2 L4 14 H11 L11 22 L20 10 H13 Z',
  FlashOn: 'M13 2 L4 14 H11 L11 22 L20 10 H13 Z',

  // ── FlipCamera ──────────────────────────────────────────────────────────
  // Two semi-circles forming a rotation indicator with arrowheads. Reads
  // as "swap cameras" at 22pt.
  // Top arc + arrowhead, bottom arc + arrowhead.
  FlipCamera:
    'M4 12 A8 8 0 0 1 18 7 M18 7 L14 7 M18 7 L18 11 ' +
    'M20 12 A8 8 0 0 1 6 17 M6 17 L10 17 M6 17 L6 13',

  // ── Grid (rule of thirds) ───────────────────────────────────────────────
  // 3x3 grid. Frame + two horizontal + two vertical interior lines.
  Grid:
    'M3 3 H21 V21 H3 Z M9 3 V21 M15 3 V21 M3 9 H21 M3 15 H21',

  // ── Lock (AE/AF pill icon — small accent before label, optional) ───────
  // Padlock outline, used in the lock pill if a leading glyph is desired.
  Lock:
    'M7 11 V8 A5 5 0 0 1 17 8 V11 ' +
    'M5 11 H19 V21 H5 Z',

  // ── ImagePlaceholder (empty last-photo thumb) ──────────────────────────
  // Simple framed mountain-and-sun glyph — reads as "photo".
  ImagePlaceholder:
    'M3 5 H21 V19 H3 Z M3 16 L9 11 L13 14 L17 10 L21 14 ' +
    'M16 7 A1.2 1.2 0 1 1 16 9.4 A1.2 1.2 0 1 1 16 7 Z',

  // ── Gear (Settings) ───────────────────────────────────────────────────
  // Simplified 8-tooth cog — outer toothed ring + inner circle. The
  // <SkiaIcon> stroke renders this as a solid outline gear at 22pt.
  // Path: outer cog octagonal-ish outline + center hub.
  Gear:
    'M12 8.5 A3.5 3.5 0 1 1 12 15.5 A3.5 3.5 0 1 1 12 8.5 Z ' +
    'M12 2 L13.2 4.6 L16 4 L16.8 6.8 L19.6 7.8 L19 10.6 ' +
    'L21.4 12 L19 13.4 L19.6 16.2 L16.8 17.2 L16 20 ' +
    'L13.2 19.4 L12 22 L10.8 19.4 L8 20 L7.2 17.2 ' +
    'L4.4 16.2 L5 13.4 L2.6 12 L5 10.6 L4.4 7.8 ' +
    'L7.2 6.8 L8 4 L10.8 4.6 Z',

  // ── HeartOff (favorite empty) ─────────────────────────────────────────
  // Outline heart, two arcs and a V-tip.
  HeartOff:
    'M12 20 L4 12 A4.5 4.5 0 0 1 12 7 A4.5 4.5 0 0 1 20 12 Z',

  // ── HeartOn (favorite active) ─────────────────────────────────────────
  // Identical path, intended to render as a stroked + filled glyph by the
  // caller via a thicker stroke. Caller passes accent color.
  HeartOn:
    'M12 20 L4 12 A4.5 4.5 0 0 1 12 7 A4.5 4.5 0 0 1 20 12 Z',

  // ── Torch (continuous light) ──────────────────────────────────────────
  // Sun-like radial glyph: center circle + 8 short rays. Distinguishes
  // visually from the lightning-bolt Flash glyph which fires only at
  // capture time. Caller paints with accent color when torchMode === 'on'.
  Torch:
    'M12 8 A4 4 0 1 1 12 16 A4 4 0 1 1 12 8 Z ' +
    'M12 2 L12 5 M12 19 L12 22 ' +
    'M2 12 L5 12 M19 12 L22 12 ' +
    'M5 5 L7 7 M17 17 L19 19 ' +
    'M5 19 L7 17 M17 7 L19 5',
} as const;

export type IconName = keyof typeof IconPath;
