# Phase 04 — End-to-end verification + ship

## Context Links

- Parent plan: `./plan.md`
- Prior phases: `./phase-01-...md`, `./phase-02-...md`, `./phase-03-...md`
- Camera consumer: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/components/camera/preset-strip.tsx`
- Editor consumer: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/components/editor/editor-preset-list.tsx`
- Capture pipeline (R3 invariant guard): grep `gradeAndEncodeJpeg` + `uniformsFromGrade` callers

## Overview

- **Priority:** P1 — gates the v1.1 release tag
- **Status:** Pending — blocked by Phase 03
- **Description:** Final verification pass. Confirm all 28 presets render in both PresetStrip (camera) and EditorPresetList (editor), capture parity holds, fps is unchanged, and ship-blocking smoke tests pass on iPhone 16 Pro. No new code; this phase is QA + the docs/changelog update.

## Key Insights

- **Editor preset visibility is automatic** — `EditorScreen.tsx:64` pulls `presets` from `usePresets()`, which already returns `[...FILM_PRESETS, ...customs]` (`use-presets.ts:76`). No code change is needed in the Editor for Pro Looks to appear; we only need to **verify** it.
- **PresetStrip already accepts a dynamic `presets` prop** (`preset-strip.tsx:34`) — same contract; verify only.
- **Capture path uses `uniformsFromGrade(adjustments)` overload** that takes the full `ImageAdjustments` (not the legacy 20-element matrix) — confirmed in `color-shader-uniforms.ts:150–164`. Pro presets flow through correctly.
- The 5 new presets exercise SkSL paths the 23 classics never do at non-identity values. Any latent SkSL bug specific to non-zero split-tone or non-identity tone-curve will surface only in this phase. Have a fallback plan if one preset shows a regression.

## Requirements

### Functional
- All 28 presets visible and selectable in **PresetStrip** (camera screen).
- All 28 presets visible and selectable in **EditorPresetList** (editor screen).
- Each Pro preset's live preview matches its captured still (R3 invariant).
- Switching presets is instant (no perceptible lag) on iPhone 16 Pro.
- "Save as custom" flow works while a Pro preset is the active one (smoke only).

### Non-functional
- Preview holds 30fps with any Pro preset active on iPhone 16 Pro.
- No new TypeScript errors, no new ESLint errors introduced by the three implementation phases.
- `docs/development-roadmap.md` updated to mark v1.1 Pro Looks Pack shipped.

## Architecture

```
Verification surface:

  Camera screen → CameraViewfinder → PresetStrip
                                    └── presets prop (28 items)
                                    └── PresetCell (renders thumbnail + label)
                                    └── on tap → useCameraFilter applies adjustments
                                                    └── live SkSL preview (color-shader.ts)
                                    └── on capture → gradeAndEncodeJpeg
                                                    └── uniformsFromGrade(adjustments)
                                                    └── still SkSL render (same shader)

  Editor screen → EditorPresetList (28 items)
                  └── on select → applyPreset (state update)
                                 └── re-renders preview with new adjustments
```

The verification IS the architecture — confirm both render paths produce matching output.

## Related Code Files

**Modify:**
- `docs/development-roadmap.md` — mark v1.1 Pro Looks Pack shipped (date line + status)
- ~~`docs/project-changelog.md`~~ — confirmed absent 2026-05-09; skip.

**Verify (no edits expected):**
- `src/components/camera/preset-strip.tsx`
- `src/components/editor/editor-preset-list.tsx`
- `src/screens/EditorScreen.tsx`
- `src/hooks/use-presets.ts`
- `src/services/color-shader-uniforms.ts`

## Implementation Steps

1. **Build a clean dev session**: kill Metro, `yarn start --reset-cache`, run on iPhone 16 Pro.
2. **Camera screen smoke**:
   - Open Camera. Scroll PresetStrip end-to-end. Count visible Pro entries → must be 5 (`teal_orange`, `cross_process`, `korean_bright`, `bleach_bypass`, `cyanotype`).
   - For each Pro preset: tap → confirm live preview changes to the expected look (sniff test against the description in plan.md section 2).
   - Tap shutter while each Pro preset active. Inspect captured JPEG in Photos. Compare to viewfinder — visually identical (R3).
3. **Editor screen smoke**:
   - From the captured photo (or any photo), enter Editor.
   - Scroll EditorPresetList horizontally. Confirm all 5 Pro entries appear at the end of the list.
   - Tap each Pro preset → preview updates to match the look applied in-camera.
4. **fps check** (eyeball on device — no FPS overlay shipped today):
   - Hold camera on a busy scene. Switch through Pro presets in sequence. No visible stutter, no frame drops.
   - If degradation observed, profile via Xcode Instruments (Time Profiler + Core Animation FPS). Filing a perf bug is preferable to gating ship — the SkSL cost is preset-independent, so a true regression would mean the engine itself slowed.
5. **"Save preset" flow smoke** (already shipped, just verify Pro presets don't break it): activate `teal_orange`, open editor "save current as custom" → save → return to editor list → custom appears, applies correctly.
6. **Typecheck**: `yarn tsc --noEmit`. (No `yarn lint` script in `package.json` as of 2026-05-09 — skip lint step.)
7. **Docs update**:
   - In `docs/development-roadmap.md`: locate the v1.1 row and mark Pro Looks Pack status as shipped with today's date (2026-05-09 or actual ship date).
   - `docs/project-changelog.md` does not exist (confirmed 2026-05-09); skip changelog append.
8. **Commit & PR**: conventional commit `feat(presets): v1.1 Pro Looks Pack — 5 advanced presets + category field`.

## Todo List

- [ ] Clean dev rebuild on iPhone 16 Pro
- [ ] Verify all 5 Pro presets in PresetStrip (camera)
- [ ] Verify all 5 Pro presets in EditorPresetList (editor)
- [ ] Capture parity smoke per Pro preset (live = still)
- [ ] fps stable on iPhone 16 Pro across all Pro presets
- [ ] "Save as custom" flow works with Pro preset active
- [ ] `yarn tsc --noEmit` clean
- [ ] Update `docs/development-roadmap.md`
- [ ] Commit + PR

## Success Criteria

- All checkboxes above resolved.
- A reviewer can pull the branch, run on device, see 28 presets, and confirm Pro Looks render correctly without reading internal docs.
- Roadmap shows v1.1 Pro Looks Pack as shipped.

## Risk Assessment

- **Risk:** A specific Pro preset triggers a latent SkSL bug (e.g., split-tone math wrong at certain hue/sat combos). **Mitigation:** isolate which field — toggle individual v1.3 fields in the spike harness to find the culprit. If it's an engine bug, file separately and ship the affected Pro preset with a value that avoids the bug pending a fix.
- **Risk:** fps regression on a specific Pro preset (shouldn't happen — shader cost is preset-independent — but verify). **Mitigation:** if seen, it's almost certainly a measurement artifact (background app, thermal). Repeat after cool-down.
- **Risk:** Roadmap doc structure unknown — may need new sections. **Mitigation:** read `docs/development-roadmap.md` first; conform to its current convention rather than imposing a new one.

## Security Considerations

None — verification + docs only.

## Next Steps

- **Unblocks:** v1.1 release tag.
- **Followup (v1.2):**
  - Category tabs UI in PresetStrip + EditorPresetList (consumes `preset.category`).
  - LUT (.cube) import.
  - Sample-image thumbnails (replacing hex swatches).
  - Editor surface for users to author Pro-tier looks (HSL panel + tone-curve panel UI already exist per memory; need a "save as preset" flow that captures v1.3 fields — verify in this phase whether `save-preset-dialog.tsx` already does so).
