---
title: "v1.2 Lens Adjustment — physical lens picker + zoom slider"
description: "Discrete lens picker (0.5×/1×/3×/5×) + horizontal zoom slider, both writing to the existing zoom SharedValue."
status: pending
priority: P1
effort: 1.5d
branch: dev
tags: [camera, zoom, lens, ui, v1.2]
created: 2026-05-09
---

# Plan — v1.2 Lens Adjustment

**Created:** 2026-05-09
**Status:** Planned — all decisions locked 2026-05-09; ready to execute
**Depends on:** v1.1 Pro Looks Pack shipped (no engine dependency — purely camera control surface)

---

## 1. Goal

Ship physical-lens picker + zoom slider. Make the zoom UX competitive with Apple Camera / Halide. **Out of scope:** lens character filters (anamorphic, chromatic aberration, swirly bokeh) — those are deferred to v1.3+.

## 2. Locked-in Decisions

1. **Strategy = Virtual multi-cam (Strategy A).** The codebase already calls `useCameraDevice(position)` (camera-screen.tsx:58), which returns the platform's preferred virtual device — on iPhone Pro that's the auto-switching triple/quad. iOS picks the right physical lens when zoom crosses a breakpoint. We do NOT switch `CameraDevice` instances per lens — switching physical devices forces a session reconfigure and a 200–500ms black flicker. Lens picker = UI shortcut that sets `zoom.value` to the snap point.
2. **Single source of truth = `controls.zoom: SharedValue<number>`.** Pinch (existing) and slider (new) and lens-picker buttons (new) all write to the same SV and call `controller.setZoom(v)` on JS thread. ZoomLevelPill already subscribes — it stays unchanged.
3. **Lens picker style = discrete buttons** showing `0.5×` / `1×` / `3×` (or `5×`). Hide unavailable lenses entirely (don't gray out). On front cam: hide picker (only 1 lens), keep slider for digital zoom.
4. **Snap points derived from device.** `[device.minZoom, ...device.zoomLensSwitchFactors]` — e.g. iPhone 16 Pro Max returns `[0.5, 1, 5]`; iPhone SE returns `[1]` (no picker shown).
5. **Slider range = `[device.minZoom, min(device.maxZoom, 10)]`** — same cap as the existing pinch (use-viewfinder-gestures.ts via camera-viewfinder.tsx:117).
6. **No new persistent state.** Zoom + lens choice reset on flip and on screen unmount, matching existing semantics from use-camera-controls.ts:99-110.
7. **No category tabs / settings entry.** Keep chrome flat.
8. **Slider haptics:** `selection` haptic on snap. Use `expo-haptics` if dep present; otherwise defer haptic to v1.2.1.
9. **Slider placement:** hidden by default, appears on any zoom interaction (pinch / lens-pick / drag), auto-hides 2s after last interaction (Apple Camera style).
10. **LensPicker placement:** separate small strip directly above PresetStrip. Existing `ZoomLevelPill` stays for fractional zoom values (`1.4×`, `2.7×`).
11. **Front-cam zoom cap:** use device's actual `maxZoom`, do NOT apply the rear 10× cap (front sensor degrades well before 10×).
12. **Tap on currently-active lens button:** always snap to button value (predictable, no special-case logic).

## 3. Phases

| # | File | Title | Blocks |
|---|---|---|---|
| 01 | [phase-01-audit-zoom-and-lens-state.md](./phase-01-audit-zoom-and-lens-state.md) | Audit current zoom plumbing + document add-vs-extend boundaries | 02 |
| 02 | [phase-02-lens-picker-and-zoom-slider.md](./phase-02-lens-picker-and-zoom-slider.md) | Build LensPicker + ZoomSlider; wire to existing `zoom` SV (merged because they share state) | 03 |
| 03 | [phase-03-verify-and-ship.md](./phase-03-verify-and-ship.md) | Smoke test on iPhone 16 Pro + front cam + roadmap/changelog update | — |

**Note on shape:** original brief suggested 4 phases (split lens-picker and slider). Merged 02+03 into one phase because they share the exact same state surface (`zoom` SV, `device.zoomLensSwitchFactors`, `controller.setZoom`) and ship together — splitting would force two passes through the same files. Verification stays a separate phase to keep ship-readiness gating clean.

## 4. Key Dependencies

- vision-camera v5 `CameraDevice.zoomLensSwitchFactors` (CameraDevice.nitro.d.ts:479) — primary API. Confirmed available in the installed version.
- Existing `useViewfinderGestures` pinch path (use-viewfinder-gestures.ts:144-162). New writers go through the same `cameraRef.current?.controller?.setZoom(v)` JS-thread call.
- Existing `ZoomLevelPill` (zoom-level-pill.tsx) — auto-displays whenever the SV changes; no edits needed.

## 5. Success Criteria

- Tapping a lens button on iPhone 16 Pro snaps zoom to `0.5` / `1` / `5` and the system crosses the lens transition without a black flicker (because virtual device handles it).
- Slider drags smoothly across the full range; snap points provide haptic + visual notch at lens breakpoints.
- Pinch + slider + lens buttons stay coherent: any one of them updates the SV, the other two reflect it.
- On front cam: LensPicker hidden, slider visible (digital zoom 1×–10×).
- On iPhone SE / single-lens devices: LensPicker hidden (only 1 snap point), slider visible (1×–maxZoom).
- No fps regression on iPhone 16 Pro at 30fps target.

## 6. Out of Scope (Deferred to v1.3+)

- Anamorphic / lens-character filters (chromatic aberration, swirly bokeh, vintage flare).
- Macro lens auto-engage on close subjects (iPhone Pro behavior).
- Optical-zoom-only mode (block digital zoom past last optical lens).
- Per-lens preset preferences ("always use Kodak Gold on telephoto").
- Slider gesture velocity → zoom-rate (acceleration zoom). KISS — linear only for v1.2.
