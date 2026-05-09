# Phase 03 — Implement 5 Pro Looks presets in `presets-pro.ts`

## Context Links

- Parent plan: `./plan.md` (section 2 — preset spec table)
- Phase 01 (blocker): `./phase-01-add-category-field-to-preset-type.md` — `category: 'pro'` value
- Phase 02 (blocker): `./phase-02-split-presets-into-classic-and-pro-files.md` — target file exists
- Type contract: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/types/index.ts:3–35` (`ImageAdjustments` v1.3 fields)
- Defaults / identity: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/constants/defaults.ts`
- Engine pipeline: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/services/colorMatrix.ts` (matrix path), `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/services/color-shader-uniforms.ts` (full v1.3 SkSL uniforms)

## Overview

- **Priority:** P1 — the actual feature shipping in v1.1 Pro Looks Pack
- **Status:** Pending — blocked by Phase 02
- **Description:** Add 5 advanced preset entries to `presets-pro.ts`. Each preset exercises v1.3 engine fields (split-tone, HSL per-band, tone curve) that the existing 23 builtins leave at identity. Numerical values are spike work (calibrate live on device); this phase locks **which fields each preset must populate**.

## Key Insights

- **`buildColorUniforms()` already handles partial v1.3 input correctly** (`color-shader-uniforms.ts:109–143`). Optional fields default to identity via `pad8()` for HSL, `vec4Curve()` for tone curve, and `hueSatToTint()` returning `[0,0,0,0]` when sat is 0/undefined. Each preset only needs to set the fields it actually uses — no need to fill all 8 HSL bands or all 4 curve points unless the preset exercises them.
- **HSL band order (defaults.ts:82–93):** `[red, orange, yellow, green, aqua, blue, purple, magenta]` — values in `-1..1`. Hue: `±60°`. Saturation: `-1` → 0 (kill), `0` → 1× (identity), `+1` → 2× (boost). Luminance: `±0.3`.
- **Split-tone hue is in degrees 0–360** (per `color-shader-uniforms.ts:80`), saturation 0–1.
- **Tone curve:** must be exactly 4 points; `vec4Curve()` falls back to identity if length ≠ 4 (`color-shader-uniforms.ts:101`). Anchor inputs at `0`, `~0.33`, `~0.66`, `1` and shape the outputs to taste.
- **Capture path uses the same uniforms** via `uniformsFromGrade(adjustments)` — R3 invariant intact. No changes needed there.
- **iPhone 16 Pro** is the calibration device (NOT iPhone 12 mini as plan.md says). 30fps target inherits from v1.0; verify in viewfinder while spiking.
- File-size cap: each Pro preset literal is ~10–12 lines (id, name, description, thumbnail, category, adjustments-block with 5–8 v1.3 fields). 5 presets × ~12 lines + header/import ≈ 70–80 lines total in `presets-pro.ts`. Comfortably under 200.

## Requirements

### Functional — per-preset field contract

| Preset | Required v1.3 fields populated | Matrix-knob baseline |
|---|---|---|
| `teal_orange` | `splitToneShadow{Hue:200,Sat:0.5–0.7}`, `splitToneHighlight{Hue:30,Sat:0.5–0.7}` | `contrast:1.15`, `saturation:0.95`, brightness/temp ≈ 0 |
| `cross_process` | `toneCurve` (S-curve: lift `0.33` slightly, push `0.66` higher), `splitToneShadow{Hue:~190 cyan,Sat:~0.4}`, `splitToneHighlight{Hue:~50 yellow,Sat:~0.5}`, `hslSaturations` (negative on green idx 3 + aqua idx 4) | `contrast:1.2`, `saturation:1.1` |
| `korean_bright` | `toneCurve` (lift shadow: `{0.33,0.45}`, slightly raise highlight), `hslSaturations` (negative on red idx 0 + orange idx 1 to mute skin), `hslLuminances` (positive on idx 0–1 to brighten skin), `fade:0.18` | `brightness:0.06`, `contrast:0.95`, `saturation:0.9` |
| `bleach_bypass` | `toneCurve` (high-contrast S: crush shadows to ~0.18, push highlights to ~0.85), `hslSaturations` (≈ −0.5 across all 8 bands) | `contrast:1.35`, `saturation:0.45` |
| `cyanotype` | `splitToneShadow{Hue:220,Sat:0.85}`, `splitToneHighlight{Hue:195,Sat:0.55}` | `saturation:0` (kills color completely so split-tone owns the palette), `contrast:1.1`, optional `fade:0.1` |

All five presets must also set: `id`, `name`, `description`, `thumbnail` (hex swatch), `category: 'pro'`, and the 10 base knobs (brightness/contrast/saturation/temperature/tint/highlights/shadows/fade/grain/vignette) — fields the type still requires non-optionally.

### Non-functional
- `presets-pro.ts` stays under 200 lines.
- `yarn tsc --noEmit` passes (TS will catch any malformed field — `hslHueShifts` must be `number[]`, etc.).
- Live preview at 30fps on iPhone 16 Pro for each new preset (the v1.3 SkSL is the same shader regardless of preset values — perf is constant, only verify no regression).
- Each preset is **qualitatively distinct** from any of the 23 classic presets (subjective sniff test, see Success Criteria).

## Architecture

```
ImageAdjustments fields driving each Pro Look (post-Phase-01 type, v1.3 engine):

  matrix path (colorMatrix.ts):
    brightness, contrast, saturation, temperature, tint,
    highlights, shadows, fade
                                        ↓ buildColorMatrix() → cmRow0/1/2/cmBias

  v1.3 path (color-shader-uniforms.ts):
    splitToneShadowHue/Sat       → splitShadowTint
    splitToneHighlightHue/Sat    → splitHighlightTint
    hslHueShifts[8]              → hslHueRGYG/ABPM
    hslSaturations[8]            → hslSatRGYG/ABPM
    hslLuminances[8]             → hslLumRGYG/ABPM
    toneCurve[4]                 → toneCurveX/Y

  per-pixel post (camera-viewfinder + capture path):
    grain, vignette
```

Each preset is data only — no engine code touched.

## Related Code Files

**Modify:**
- `src/constants/presets-pro.ts` — replace `[]` stub with 5 entries

**Reference (read-only):**
- `src/types/index.ts` — `ImageAdjustments` field signatures
- `src/constants/defaults.ts` — identity values + band order
- `src/services/color-shader-uniforms.ts` — confirms partial-fields-OK behavior

**Verify (no edits expected):**
- `src/hooks/use-presets.ts` — `presets` array becomes length 28
- `src/components/editor/editor-preset-list.tsx` — renders new 5
- `src/components/camera/preset-strip.tsx` — renders new 5

## Implementation Steps

1. **Spike harness**: open `CameraSpike` screen on iPhone 16 Pro (registered in `App.tsx`, no Home affordance — reach via debug deep link). Use the live preview to dial values per preset. Keep one preset's adjustments in a scratchpad while iterating.
2. **Author each preset** in this order, easiest → hardest:
   1. `cyanotype` (only 4 fields beyond baseline) — confirm split-tone behavior end-to-end with `saturation:0`.
   2. `teal_orange` — symmetric split-tone.
   3. `bleach_bypass` — combines tone curve + uniform HSL desat.
   4. `cross_process` — split-tone + tone curve + selective HSL.
   5. `korean_bright` — most fields touched (curve + HSL sat + HSL lum + fade).
3. **For each preset**, write the literal in `presets-pro.ts` like:
   ```ts
   {
     id: 'teal_orange',
     name: 'Teal & Orange',
     description: 'Hollywood blockbuster — orange skin, teal shadows',
     thumbnail: '#1F5F6B',           // pick a hex that hints the look
     category: 'pro',
     adjustments: {
       brightness: 0, contrast: 1.15, saturation: 0.95,
       temperature: 0, tint: 0, highlights: 0, shadows: 0,
       fade: 0, grain: 0.1, vignette: 0.18,
       splitToneShadowHue: 200, splitToneShadowSat: 0.6,
       splitToneHighlightHue: 30, splitToneHighlightSat: 0.55,
     },
   },
   ```
   Only set v1.3 fields the preset actually uses; identity defaults handle the rest.
4. **Capture parity check** (R3 invariant): for each new preset, take a still capture and overlay against live preview at the same scene — they must match (the matrix + uniforms path is shared).
5. `yarn tsc --noEmit` — clean.
6. **fps check on iPhone 16 Pro**: preview should hold 30fps with each Pro preset selected. The shader cost is identical regardless of preset values — if fps drops, it's a separate engine issue, not preset data.
7. **Sniff test**: switch between each Pro preset and any classic preset. Each Pro look should be visibly distinct. If `teal_orange` looks like `cinematic`, the split-tone values are too weak.

## Todo List

- [ ] Spike `cyanotype` values on iPhone 16 Pro
- [ ] Spike `teal_orange` values
- [ ] Spike `bleach_bypass` values
- [ ] Spike `cross_process` values
- [ ] Spike `korean_bright` values
- [ ] Add all 5 entries to `presets-pro.ts`
- [ ] `yarn tsc --noEmit` passes
- [ ] Capture parity verified per preset (preview vs still)
- [ ] 30fps preview confirmed on iPhone 16 Pro
- [ ] Sniff test: each Pro preset is qualitatively distinct from all 23 classics
- [ ] `presets-pro.ts` line count under 200

## Success Criteria

- `FILM_PRESETS.length === 28` at runtime.
- All 5 Pro presets selectable in PresetStrip (camera) and EditorPresetList (editor).
- Live preview matches still capture for each new preset (R3 invariant).
- 30fps preview held on iPhone 16 Pro.
- Each Pro look visibly distinct vs any of the 23 classics (subjective).
- `presets-pro.ts` under 200 lines.

## Risk Assessment

- **Risk:** Numerical spike values not nailed in one sitting — Pro Looks shipped feel "off". **Mitigation:** Treat values as the iterable part. Land them once they pass sniff test; budget a follow-up tweak commit before v1.1 release if user feedback flags any.
- **Risk:** A bug in `buildColorUniforms()` / SkSL math causes wrong colors only for combinations not yet exercised by classics. **Mitigation:** test each preset's fields in isolation first — start with `cyanotype` (only split-tone), then add others. If split-tone works alone but breaks when combined with HSL, file a separate engine bug; don't paper it over with preset values.
- **Risk:** Tone curve with non-monotonic outputs causes inversion. **Mitigation:** keep curve outputs monotonically non-decreasing across the 4 anchor inputs.
- **Risk:** `bleach_bypass` near-monochrome look could feel similar to `acros_100` (B&W). **Mitigation:** keep `saturation: 0.45` (not 0) so a hint of color leaks through; sniff-test specifically against `acros_100`, `ilford_hp5`, `kodak_trix`.
- **Risk:** Editor `save-preset-dialog.tsx` flow breaks if a user "saves a preset" while a Pro preset is active and the saved literal lacks all v1.3 fields. **Mitigation:** verified — `save-preset-dialog.tsx` constructs from current `adjustments`, which carries all v1.3 fields if active. Worth a manual smoke pass on the editor's "save current as preset" flow with `teal_orange` active.

## Security Considerations

None — preset data is static, bundled at build time, no user input enters this path.

## Next Steps

- **Unblocks:** Phase 04 (verification + visual smoke pass).
- **Followup not in this phase:**
  - LUT (.cube) import → v1.2 (still out of scope).
  - Better thumbnails (sample-image instead of solid hex) → v1.2.
  - Category tabs UI (All / Classic / B&W / Cinema / Vintage / Pro) → v1.2.
