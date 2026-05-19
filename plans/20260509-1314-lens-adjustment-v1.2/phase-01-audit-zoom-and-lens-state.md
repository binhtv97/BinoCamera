# Phase 01 — Audit Zoom + Lens State (no code changes)

## Context Links

- Plan overview: [plan.md](./plan.md)
- vision-camera device API: `node_modules/react-native-vision-camera/lib/specs/inputs/CameraDevice.nitro.d.ts` (esp. lines 442-479: `minZoom`, `maxZoom`, `zoomLensSwitchFactors`, `physicalDevices`, `isVirtualDevice`).
- Existing zoom path:
  - `src/screens/camera-screen.tsx:58` — `useCameraDevice(controls.position)` returns the virtual default device.
  - `src/hooks/use-camera-controls.ts:18-19, 87, 109, 143-148` — `zoom` SharedValue ownership.
  - `src/components/camera/use-viewfinder-gestures.ts:99-162` — pinch gesture writes to SV + throttled `controller.setZoom`.
  - `src/components/camera/camera-viewfinder.tsx:114-118` — pinch min/max derived from device with 10× hard cap.
  - `src/components/camera/zoom-level-pill.tsx` — passive read-only listener on SV.

## Overview

- **Priority:** P0 (blocks phase-02).
- **Status:** pending.
- **Description:** No code changes. Confirm assumptions about current zoom + device handling on a real iPhone 16 Pro device, write findings to `reports/phase-01-audit.md`, lock the API contract for the new components.

## Key Insights from Pre-Audit Read

1. **Current device acquisition uses `useCameraDevice(position)`** which returns iOS's default *virtual* multi-cam device for that position — already handles auto-lens-switching behind the scenes when `controller.setZoom` crosses a `zoomLensSwitchFactors` value. We do not need a separate "switch physical device" code path. (Confirmed by reading useCameraDevice.js:19-20: it filters from `useCameraDevices()` returning the platform-preferred match.)
2. **`zoomLensSwitchFactors` returns `[1, 3]` (older Pro) or `[1, 5]` (15/16 Pro Max) or `[]` (single-lens devices like iPhone SE / front cam)**. Combined with `device.minZoom` (0.5 if ultrawide present, else 1.0), this is the full lens snap-point list.
3. **`zoom` is NOT a SkiaCamera prop** in v5; SkiaCamera passes everything else through to the underlying `<Camera>` via `useCamera({...props})` (SkiaCamera.tsx:306-312). Zoom must always go through `controller.setZoom`. The SharedValue is for *UI feedback only* (pill rendering); the imperative call is what actually moves the lens.
4. **`device.neutralZoom` was removed in v5** (per use-camera-controls.ts:18 comment). Do not look for it.
5. **Pinch already handles gesture-driven zoom correctly** — throttled at 16ms (60Hz) during gesture + final commit at end. The new slider can borrow the same throttling primitive (extract to a tiny shared util — DRY).
6. **`min(device.maxZoom, 10)` cap** is at camera-viewfinder.tsx:117. Keep it the same in slider; do NOT raise — high digital zoom looks awful on telephoto sensors past 10×.

## Requirements

### Functional

- Document on the dev iPhone 16 Pro:
  - `device.id`, `device.localizedName`, `device.isVirtualDevice`, `device.physicalDevices.length`, `device.minZoom`, `device.maxZoom`, `device.zoomLensSwitchFactors` for back camera.
  - Same for front camera.
- Confirm that calling `controller.setZoom(5)` on iPhone 16 Pro back camera triggers the system to switch from wide to 5× telephoto with no JS-side reconfigure.
- Confirm pinch-to-zoom currently crosses lens transitions seamlessly (smoke check).

### Non-Functional

- Audit findings written to `reports/phase-01-audit.md` (≤ 80 lines).
- No code changes in this phase.

## Architecture

```
                  ┌─────────────────────────────┐
                  │  controls.zoom: SV<number>  │  (single source of truth)
                  └──────────────┬──────────────┘
                                 │ writes
                ┌────────────────┼────────────────┐
                ▼                ▼                ▼
         ┌──────────┐     ┌────────────┐   ┌───────────┐
         │  Pinch   │     │ ZoomSlider │   │LensPicker │   (writers, phase-02)
         │ (exists) │     │   (new)    │   │   (new)   │
         └──────────┘     └────────────┘   └───────────┘
                ▲                                 ▲
                │ reads (display only)            │
         ┌──────┴──────┐                          │
         │  ZoomPill   │                          │
         │  (exists)   │                          │
         └─────────────┘                          │
                                                  │
         All writers also call:                   │
         cameraRef.current?.controller?.setZoom(v)
         (already throttled in pinch path; reuse) │
```

## Related Code Files

- **Read-only (this phase):**
  - `src/screens/camera-screen.tsx`
  - `src/components/camera/camera-viewfinder.tsx`
  - `src/components/camera/use-viewfinder-gestures.ts`
  - `src/components/camera/zoom-level-pill.tsx`
  - `src/hooks/use-camera-controls.ts`
- **No edits this phase.**

## Implementation Steps

1. Run app on iPhone 16 Pro. Add temporary `console.log(JSON.stringify({minZoom, maxZoom, zoomLensSwitchFactors, isVirtualDevice, physicalDeviceCount: physicalDevices.length, localizedName, id}))` inside `CameraScreen` (right after `useCameraDevice` returns) for **back** position. Capture the log line. Remove the log.
2. Repeat step 1 for **front** position.
3. (Optional, if time) Repeat on a teammate's iPhone SE or non-Pro to validate single-lens behavior. If unavailable, document the assumption and flag.
4. Smoke test: pinch from minZoom → maxZoom continuously. Note any black flicker, freeze, or fps drop at lens transitions.
5. Write `reports/phase-01-audit.md` with: device tables (back + front, all tested devices), the answer to "does pinch already cross lenses cleanly?", and the 5 open questions (resolved or not) from plan.md §6.
6. Get user sign-off on plan.md §6 open questions.

## Todo List

- [ ] Run device-info log on iPhone 16 Pro back camera; record values.
- [ ] Run device-info log on iPhone 16 Pro front camera; record values.
- [ ] (Optional) Repeat on a single-lens device.
- [ ] Smoke test pinch across lens transitions; document any glitches.
- [ ] Write `reports/phase-01-audit.md`.
- [ ] Confirm plan.md §6 open questions resolved with user.

## Success Criteria

- `reports/phase-01-audit.md` exists with concrete `zoomLensSwitchFactors` arrays for at least the iPhone 16 Pro back + front cameras.
- Plan §6 open questions all have a user-confirmed decision (or explicit "go with the recommended default").
- Confidence locked that virtual multi-cam strategy works end-to-end for our use case.

## Risk Assessment

- **R1 (Low):** vision-camera version mismatch — installed version may report `zoomLensSwitchFactors` as `[]` even on multi-cam devices if a bug. Mitigation: log + assert non-empty on iPhone 16 Pro; if empty, fallback plan = derive snap points from `device.physicalDevices[].focalLength` ratios.
- **R2 (Low):** dev iPhone 16 Pro may not be available physically during audit. Mitigation: simulator can run the app but doesn't expose real lens hardware — audit MUST happen on device, not simulator. Block phase-02 until done.
- **R3 (Trivial):** temporary console.log accidentally left in commit. Mitigation: explicit step 1 cleanup; code-reviewer agent will catch.

## Security Considerations

- No new permissions, no new entitlements, no new data flows. Audit is read-only on device APIs already granted by camera permission.

## Next Steps

- Phase-02 builds LensPicker + ZoomSlider components based on the audit results.
- If `zoomLensSwitchFactors` is `[]` on a target device (R1), phase-02 plan must add a fallback derivation step before component work.
