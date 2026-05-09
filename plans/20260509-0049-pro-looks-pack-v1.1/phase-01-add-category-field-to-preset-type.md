# Phase 01 — Add `category` field to FilmPreset type + backfill 23 builtins

## Context Links

- Parent plan: `./plan.md`
- Type to extend: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/types/index.ts` (lines 39–45)
- File to backfill: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/constants/presets.ts` (172 lines, 23 entries)
- Consumers (must still compile): `src/hooks/use-presets.ts`, `src/hooks/use-camera-filter.ts`, `src/components/camera/preset-strip.tsx`, `src/components/editor/editor-preset-list.tsx`, `src/components/editor/save-preset-dialog.tsx`, `src/screens/EditorScreen.tsx`

## Overview

- **Priority:** P1 — gates Phase 02 (file split) and Phase 03 (5 new presets)
- **Status:** Pending
- **Description:** Introduce a `category` discriminator on `FilmPreset` so the existing 23 presets and the 5 new Pro Looks can be grouped (and surfaced via category tabs in v1.2). This phase is type-only + data-only — no runtime behavior change.

## Key Insights

- `FilmPreset` is a flat shape with no existing taxonomy field — every consumer treats `FILM_PRESETS` as a homogeneous array.
- `save-preset-dialog.tsx` constructs `FilmPreset` literals at runtime for user-saved presets. If `category` is non-optional, the dialog must default it. Decision: make `category` **required on the type** but supply a default of `'classic'` in any user-facing constructor (avoid ambiguity in `FILM_PRESETS`; force the dev to think when adding a builtin).
- Custom presets persisted before this change have no `category` — `hydratePreset()` in `use-presets.ts` already merges with `DEFAULT_ADJUSTMENTS`. Mirror that pattern: hydrate stored customs with `category: 'classic'` if missing.
- Five categories cover all 23 + 5 new: `classic`, `bw`, `cinema`, `vintage`, `pro`. The `none` (Original) preset goes into `classic` — adding a sixth `'utility'` category for one entry violates YAGNI.

## Requirements

### Functional
- Add `category: PresetCategory` field to `FilmPreset`.
- Define `PresetCategory = 'classic' | 'bw' | 'cinema' | 'vintage' | 'pro'`.
- Backfill all 23 entries in `FILM_PRESETS` with the correct category.
- Hydrate stored custom presets that lack `category` to `'classic'` (back-compat for users who already saved custom presets in v1.0/v1.1).
- `save-preset-dialog.tsx` builds new custom presets with `category: 'classic'` (until v1.2 lets users pick).

### Non-functional
- `yarn tsc --noEmit` passes.
- No runtime behavior change (category is metadata only at this stage; no UI consumes it yet).
- Preset file stays under the 200-line cap after this edit (it grows by ~23 lines for the new field — going from 172 → ~195, which is over budget once the 5 new presets land. Phase 02 fixes this.)

## Architecture

```
types/index.ts
  └─ FilmPreset (existing) + new `category: PresetCategory` field
  └─ PresetCategory (new union literal type)

constants/presets.ts
  └─ FILM_PRESETS (23 entries — each gets `category: '<bucket>'`)

hooks/use-presets.ts
  └─ hydratePreset() — extend to default missing `category` to 'classic'

components/editor/save-preset-dialog.tsx
  └─ FilmPreset literal at line ~100 — add `category: 'classic'`
```

No control-flow changes. Only data-shape extension + literal backfill.

## Related Code Files

**Modify:**
- `src/types/index.ts` — add `PresetCategory` union + extend `FilmPreset`
- `src/constants/presets.ts` — backfill 23 entries
- `src/hooks/use-presets.ts` — extend `hydratePreset()` with `category` default
- `src/components/editor/save-preset-dialog.tsx` — add `category: 'classic'` to runtime-built preset

**Create:** none

**Delete:** none

## Implementation Steps

1. Open `src/types/index.ts`. Above `FilmPreset`, add:
   ```ts
   export type PresetCategory = 'classic' | 'bw' | 'cinema' | 'vintage' | 'pro';
   ```
   Add `category: PresetCategory;` as a required field on `FilmPreset` (after `thumbnail`, before `adjustments`).
2. Open `src/constants/presets.ts`. For each of the 23 entries, add `category: '<bucket>'` per the mapping below:
   - `none` → `classic`
   - `kodak_portra` → `classic`
   - `kodak_gold` → `classic`
   - `fuji_superia` → `classic`
   - `fuji_velvia` → `classic`
   - `fuji_pro400h` → `classic`
   - `cinestill_50d` → `cinema`
   - `cinestill_800t` → `cinema`
   - `cinematic` → `cinema`
   - `ilford_hp5` → `bw`
   - `kodak_trix` → `bw`
   - `polaroid_600` → `vintage`
   - `vintage_70s` → `vintage`
   - `kodak_ektar` → `classic`
   - `kodak_kodachrome` → `classic`
   - `agfa_vista` → `classic`
   - `disposable_cam` → `vintage`
   - `lomography` → `vintage`
   - `golden_hour` → `classic`
   - `blue_hour` → `classic`
   - `moody_film` → `cinema`
   - `pastel_dream` → `vintage`
   - `acros_100` → `bw`
3. Open `src/hooks/use-presets.ts`. In `hydratePreset()` (lines 25–30), add `category: p.category ?? 'classic'` to the returned object so persisted v1.0/v1.1 customs hydrate cleanly.
4. Open `src/components/editor/save-preset-dialog.tsx` (around line 100). Add `category: 'classic'` to the `FilmPreset` literal.
5. Run `yarn tsc --noEmit` — fix any TS errors. The compile error surface is exactly the four files above; if a fifth file lights up, treat it as a new consumer to investigate before patching.
6. Visual smoke check (no UI changes expected): run on iPhone 16 Pro, open camera, scroll preset strip, open Editor — all 23 presets should still render and apply identically.

## Todo List

- [ ] Add `PresetCategory` type alias to `src/types/index.ts`
- [ ] Add required `category` field to `FilmPreset`
- [ ] Backfill `category` on all 23 entries in `presets.ts`
- [ ] Update `hydratePreset()` in `use-presets.ts`
- [ ] Update `save-preset-dialog.tsx` to set `category: 'classic'`
- [ ] `yarn tsc --noEmit` passes
- [ ] Smoke test on iPhone 16 Pro — no visual regression

## Success Criteria

- TypeScript compiles with zero errors.
- App runs on iPhone 16 Pro; preset strip and Editor preset list render the same 23 presets, identical visual output.
- Persisted custom presets (if any) hydrate without runtime errors.
- Grep `category:` inside `presets.ts` returns 23 hits (one per builtin).

## Risk Assessment

- **Risk:** Making `category` required breaks any third-party / test fixture that constructs `FilmPreset` literals. **Mitigation:** grep for `: FilmPreset` and `as FilmPreset` to find all literal sites; expect only the 23 in `presets.ts` + 1 in `save-preset-dialog.tsx`.
- **Risk:** Categorization is subjective and may need revision when category tabs ship in v1.2. **Mitigation:** treat the bucket assignment as a v1 cut — document any borderline cases (e.g., `cinestill_50d` could be `classic` or `cinema`) in PR description so v1.2 has context.
- **Risk:** Custom presets stored on disk before the type change deserialize without `category`. **Mitigation:** `hydratePreset()` default handles this.

## Security Considerations

None — type-only change. No new I/O, no new user input, no new external surface.

## Next Steps

- **Unblocks:** Phase 02 (file split) and Phase 03 (5 new presets — they need `category: 'pro'` which doesn't exist until this phase lands).
- **Followup (not this phase):** Phase 02 may want to enforce category-per-file (`presets-classic.ts` only contains `category !== 'pro'`, etc.) via a runtime assertion in dev — defer judgment until Phase 02.
