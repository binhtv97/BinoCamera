# Phase 02 — Split presets.ts into classic + pro files (barrel re-export)

## Context Links

- Parent plan: `./plan.md`
- Phase 01 (blocker): `./phase-01-add-category-field-to-preset-type.md`
- File to split: `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/constants/presets.ts` (172 lines today, ~195 after Phase 01)
- Consumers (must compile unchanged): `src/hooks/use-presets.ts:11`, `src/hooks/use-camera-filter.ts:16`, indirect via prop in `preset-strip.tsx`, `editor-preset-list.tsx`, `EditorScreen.tsx`

## Overview

- **Priority:** P1 — gates Phase 03 (5 new Pro presets land in `presets-pro.ts`)
- **Status:** Pending — blocked by Phase 01
- **Description:** Restructure `presets.ts` into a barrel that re-exports a merged `FILM_PRESETS` from two sibling data files: `presets-classic.ts` (23 backfilled builtins) and `presets-pro.ts` (empty stub for Phase 03). Keep all caller imports (`from '../constants/presets'`) working unchanged.

## Key Insights

- Four files import `FILM_PRESETS` directly:
  - `src/hooks/use-presets.ts:11`
  - `src/hooks/use-camera-filter.ts:16, 63, 80`
  - `src/constants/presets.ts` (self — gone after split)
  - + indirect path via `EditorScreen` reading from `usePresets()`.
  All four should keep working with zero edits if `presets.ts` becomes a barrel.
- `use-camera-filter.ts:63` does `FILM_PRESETS.find((p) => p.id === 'kodak_portra') ?? FILM_PRESETS[1]` — relies on `kodak_portra` being in the merged array, which it will be (lives in `presets-classic.ts`). Order across the merged array also matters: callers use `FILM_PRESETS[1]` as a fallback. Decision: **preserve current order** — `presets-classic.ts` exports in the same sequence as today's lines 8–171, and the barrel concatenates `[...CLASSIC_PRESETS, ...PRO_PRESETS]` so existing index-based fallbacks stay correct.
- The 200-line cap is per file. Post-split target: `presets-classic.ts` ≈ 175 lines (just under), `presets-pro.ts` ≈ 5 lines (stub) → ≈ 80 lines after Phase 03 lands 5 entries with v1.3 fields, `presets.ts` ≈ 10 lines (barrel).
- TypeScript will not catch ID collisions between the two files at compile time (it's runtime data). Add a dev-only `console.warn` if duplicate IDs detected during module init — cheap insurance.

## Requirements

### Functional
- Create `src/constants/presets-classic.ts` — exports `CLASSIC_PRESETS: FilmPreset[]` containing all 23 entries from current `presets.ts`, in the same order, with the categories backfilled in Phase 01.
- Create `src/constants/presets-pro.ts` — exports `PRO_PRESETS: FilmPreset[] = []` (empty stub; Phase 03 fills it).
- Rewrite `src/constants/presets.ts` into a barrel: import both arrays, export `FILM_PRESETS = [...CLASSIC_PRESETS, ...PRO_PRESETS]`. Re-export anything else the old file exposed (today: only `FILM_PRESETS` — verified).
- Add a dev-mode duplicate-ID guard in the barrel.

### Non-functional
- Each new file under 200 lines.
- Zero changes to consumer files (use-presets, use-camera-filter, etc.).
- `yarn tsc --noEmit` passes.
- No fps regression (this is pure module restructure — should be a no-op at runtime aside from one extra import resolution at startup).

## Architecture

```
src/constants/
├── presets.ts                ← barrel (~10L)
│     import { CLASSIC_PRESETS } from './presets-classic';
│     import { PRO_PRESETS }     from './presets-pro';
│     export const FILM_PRESETS = [...CLASSIC_PRESETS, ...PRO_PRESETS];
│
├── presets-classic.ts        ← 23 entries (~175L after Phase 01)
│     export const CLASSIC_PRESETS: FilmPreset[] = [...];
│
└── presets-pro.ts            ← Phase 03 target (5L stub now)
      export const PRO_PRESETS: FilmPreset[] = [];
```

Module-load sequence: `presets.ts` re-exports merged array. Consumers see one named export. No public API change.

## Related Code Files

**Create:**
- `src/constants/presets-classic.ts`
- `src/constants/presets-pro.ts`

**Modify:**
- `src/constants/presets.ts` — replace contents with barrel

**Delete:** none

**Verify (no edits expected):**
- `src/hooks/use-presets.ts`
- `src/hooks/use-camera-filter.ts`
- `src/screens/EditorScreen.tsx`
- `src/components/camera/preset-strip.tsx`
- `src/components/editor/editor-preset-list.tsx`
- `src/components/editor/save-preset-dialog.tsx`

## Implementation Steps

1. **Cut**: open `src/constants/presets.ts`. Copy the entire `FILM_PRESETS` literal body (lines 8–171 in pre-Phase-01 form, post-Phase-01 with `category` fields).
2. **Create `presets-classic.ts`**:
   ```ts
   import { FilmPreset } from '../types';
   // Header comment explaining: these are the v1.0/v1.1 builtins (23 stocks),
   // matrix-only path. Pro Looks live in presets-pro.ts.
   export const CLASSIC_PRESETS: FilmPreset[] = [ /* paste 23 entries */ ];
   ```
   Confirm line count <200.
3. **Create `presets-pro.ts`**:
   ```ts
   import { FilmPreset } from '../types';
   // v1.1 Pro Looks Pack — exploits full v1.3 engine (split-tone, HSL per-band,
   // tone curve). Populated by Phase 03; currently empty.
   export const PRO_PRESETS: FilmPreset[] = [];
   ```
4. **Rewrite `presets.ts`** as a barrel:
   ```ts
   import { FilmPreset } from '../types';
   import { CLASSIC_PRESETS } from './presets-classic';
   import { PRO_PRESETS } from './presets-pro';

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
   ```
5. **Verify zero consumer edits**: `git diff --stat` should show 3 file changes inside `src/constants/` only (1 modify + 2 add).
6. `yarn tsc --noEmit` — clean.
7. Run on iPhone 16 Pro — preset strip + Editor preset list show the same 23 presets in the same order. `kodak_portra` selectable (`use-camera-filter.ts:63` fallback path works).

## Todo List

- [ ] Create `presets-classic.ts` with all 23 entries
- [ ] Create `presets-pro.ts` stub (empty array)
- [ ] Rewrite `presets.ts` as barrel + dev-mode duplicate-ID guard
- [ ] Confirm no consumer files needed editing (`git diff --stat`)
- [ ] `yarn tsc --noEmit` passes
- [ ] iPhone 16 Pro smoke: preset count = 23, order unchanged, `kodak_portra` selectable

## Success Criteria

- All three preset files under 200 lines.
- `FILM_PRESETS.length === 23` at runtime (Phase 03 will bump to 28).
- All consumers compile and run without source edits.
- `use-camera-filter.ts:63` initialPreset resolution still finds `kodak_portra`.
- No duplicate-ID warning in dev console.

## Risk Assessment

- **Risk:** Order change breaks `FILM_PRESETS[1]` fallback in `use-camera-filter.ts:63`. **Mitigation:** preserve original order in `CLASSIC_PRESETS`; barrel concatenation does not reorder.
- **Risk:** Some test fixture or storybook references `presets.ts` with a default import or namespace import. **Mitigation:** grep `from '.*constants/presets'` across the repo before split; update if found. (Spot-check today: only named imports of `FILM_PRESETS`.)
- **Risk:** A future contributor adds a Pro preset to `presets-classic.ts` by mistake. **Mitigation:** header comment in each file states the contract. Optional: add a `// invariant: every entry has category !== 'pro'` runtime assert in `presets-classic.ts` under `__DEV__`. Defer unless Phase 03 lands and a violation actually happens.
- **Risk:** Hot-reload misses one of the new files on first dev run. **Mitigation:** kill Metro and restart after the split lands.

## Security Considerations

None — file restructure only.

## Next Steps

- **Unblocks:** Phase 03 — adds 5 entries to `presets-pro.ts`.
- **Followup:** v1.2 category tabs UI can iterate `FILM_PRESETS` and group by `preset.category` without touching this file structure.
