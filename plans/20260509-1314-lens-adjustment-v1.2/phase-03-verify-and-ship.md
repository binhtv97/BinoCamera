# Phase 03 — Verify End-to-End and Ship

## Context Links

- Plan overview: [plan.md](./plan.md)
- Audit: [phase-01-audit-zoom-and-lens-state.md](./phase-01-audit-zoom-and-lens-state.md)
- Implementation: [phase-02-lens-picker-and-zoom-slider.md](./phase-02-lens-picker-and-zoom-slider.md)
- Roadmap: `docs/development-roadmap.md`
- Changelog: `docs/project-changelog.md`

## Overview

- **Priority:** P1.
- **Status:** pending (blocked by phase-02).
- **Description:** On-device verification on iPhone 16 Pro (primary calibration device) covering all interaction paths, recording mode, position flip, then update roadmap + changelog and tag the v1.2 ship.

## Key Insights

1. v1.2 is the first chrome change since v2.4 (recording grade pipeline). The viewfinder already has a lot going on (top bar, preset strip, mode toggle, shutter, last-photo-thumb, zoom pill, AE/AF lock pill, focus reticle, recording indicator). Slider + LensPicker layout has the highest risk of visual regression — focus the verification there.
2. Front cam is the easiest to forget. Always test the flip.
3. Recording mode dims chrome via `DimBlock` — slider + picker must NOT be operable mid-recording.

## Requirements

### Functional Smoke (iPhone 16 Pro)

- Back camera, photo mode:
  - Pinch from 0.5× to 5×: smooth, no black flicker, lens transitions invisible.
  - Tap each lens button (`0.5×`, `1×`, `5×`): correct snap, slider thumb jumps, pill updates.
  - Drag slider end-to-end: smooth, notches visible at 0.5/1/5, snap on release within ±0.05.
  - Slider auto-hides ~2s after release; reappears on any zoom interaction.
  - Combined: pinch to 1.4×, tap `5×`, drag slider back to 0.5× — all coherent.
- Back camera, video mode:
  - Same as above pre-recording.
  - During recording: slider + LensPicker dimmed + non-interactive (taps absorbed but don't fire).
  - Pinch still works during recording (existing behavior).
- Front camera:
  - LensPicker not rendered.
  - Slider visible (when interacting) with range matching front device.
  - Pinch zoom works within front range.
- Flip back-to-front mid-zoom: zoom resets to 1.0 (existing reset in use-camera-controls.ts:109), LensPicker disappears, slider range adjusts.

### Functional Smoke (Single-Lens Device — if available)

- LensPicker not rendered.
- Slider visible, range = `[1.0, min(maxZoom, 10)]`.

### Non-Functional

- 30fps preview holds during slider drag (the perf budget per @PERF L1).
- No console warnings introduced.
- No new linter errors.

## Architecture

(Verification phase — no new architecture. Confirms phase-02 architecture works.)

## Related Code Files

### To Modify

- `docs/development-roadmap.md` — mark v1.2 Lens Adjustment as shipped, update progress %, add ship date.
- `docs/project-changelog.md` — entry under v1.2: `feat(camera): add lens picker (0.5×/1×/3×/5×) and zoom slider`.
- `docs/system-architecture.md` — only if user reviews and finds the new component layer worth documenting (LensPicker + ZoomSlider as siblings of PresetStrip in the chrome layer). Optional.

### To Create

- `reports/phase-03-ship-report.md` — short verification log + before/after screenshots if practical.

### To Delete

- None.

## Implementation Steps

1. Build + install on iPhone 16 Pro (`npx expo prebuild` already done per 2026-05-09 observation; standard `expo run:ios --device`).
2. Run the back-camera photo-mode checklist (Functional Smoke §1). Capture results in `reports/phase-03-ship-report.md`.
3. Run video-mode checklist; verify recording-dimmed state.
4. Flip to front camera; run front-cam checklist.
5. Flip back; verify zoom reset behavior.
6. (If teammate device available) Run on iPhone SE / non-Pro for single-lens validation.
7. Profile fps with Xcode Instruments during heavy slider drag — confirm no drop below 30fps. Quick spot check; full perf sweep is overkill for this surface.
8. Update `docs/development-roadmap.md` — change v1.2 entry to `[shipped]` with date `2026-05-09` (or actual ship date).
9. Update `docs/project-changelog.md` — new entry under v1.2 heading.
10. Commit on `dev` branch with message: `feat(camera): v1.2 lens picker and zoom slider`.
11. Optionally tag (user decision): `git tag v1.2.0`.

## Todo List

- [ ] Build to iPhone 16 Pro.
- [ ] Run back-photo checklist; record findings.
- [ ] Run back-video + recording-dimmed checklist.
- [ ] Run front-cam checklist.
- [ ] Run flip-mid-zoom check.
- [ ] (Optional) Single-lens device check.
- [ ] fps spot check during slider drag.
- [ ] Write `reports/phase-03-ship-report.md`.
- [ ] Update `docs/development-roadmap.md`.
- [ ] Update `docs/project-changelog.md`.
- [ ] Commit + (optional) tag v1.2.0.

## Success Criteria

- All checklist items pass.
- fps stays ≥ 30 during slider drag at 5× zoom (worst-case CPU: telephoto + filter).
- `reports/phase-03-ship-report.md` published.
- Roadmap + changelog updated and consistent (same date, same version label).
- Clean commit on `dev`.

## Risk Assessment

- **R1 (Med):** Visual regression on a screen size we didn't test (small iPhone, large landscape Pro Max). Mitigation: simulator pass on iPhone SE (3rd gen) + iPhone 16 Pro Max for layout sanity, even if hardware-zoom behavior can't be tested there.
- **R2 (Low):** Slider + ZoomLevelPill overlap on small screens because both anchor near bottom-right. Mitigation: explicit Y-offset math in phase-02 step 6; verify visually in this phase. Adjust spacings if needed.
- **R3 (Low):** Recording-mode dim doesn't fully block slider drag (z-index). Mitigation: test by trying to drag mid-recording; expect no zoom change. If it does change, fix `pointerEvents` / DimBlock.
- **R4 (Trivial):** Forgetting to update changelog. Mitigation: it's in the todo list.

## Security Considerations

- No new attack surface. Verify no new console.log statements with PII (lens names are not PII; device IDs are technically device identifiers but already present in vision-camera logs).

## Next Steps

- v1.3 (lens character filters: anamorphic, chromatic aberration, vintage flare) — separate plan after this ships.
- If §6 Q1 was "yes haptics" and we deferred, file a v1.2.1 patch task for haptic feedback wiring.
- Consider `EditorZoomSlider` for the post-capture editor (out of scope here, but the `<ZoomSlider>` component should be reusable enough that v1.4 editor crop tool can reuse it).
