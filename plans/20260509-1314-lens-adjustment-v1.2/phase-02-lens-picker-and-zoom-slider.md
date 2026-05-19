# Phase 02 — LensPicker + ZoomSlider Components

## Context Links

- Plan overview: [plan.md](./plan.md)
- Audit: [phase-01-audit-zoom-and-lens-state.md](./phase-01-audit-zoom-and-lens-state.md), `reports/phase-01-audit.md`
- vision-camera device API: `node_modules/react-native-vision-camera/lib/specs/inputs/CameraDevice.nitro.d.ts:442-479`
- Existing zoom plumbing:
  - `src/hooks/use-camera-controls.ts:79-168` — `zoom` SV, `setZoom`.
  - `src/components/camera/use-viewfinder-gestures.ts:99-162` — pinch + throttled `controller.setZoom`.
  - `src/components/camera/camera-viewfinder.tsx:108-119, 156-159` — gesture wiring + ZoomLevelPill render.
  - `src/components/camera/zoom-level-pill.tsx` — read-only SV listener.

## Overview

- **Priority:** P1.
- **Status:** pending (blocked by phase-01).
- **Description:** Build two new components — `<LensPicker>` (discrete buttons, hidden if device has only 1 lens or on front cam) and `<ZoomSlider>` (continuous, appears during interaction, snaps at lens breakpoints). Both write to `controls.zoom` SV and call `controller.setZoom` via a shared imperative util. Pinch path stays unchanged.

## Key Insights

1. **No new state surface.** `useCameraControls.zoom` SV is the single writer target. New components consume `device` (for snap points + min/max) + `zoom` (SV) + `cameraRef` (for `setZoom`). No new hook needed.
2. **Snap points** = `[device.minZoom, ...device.zoomLensSwitchFactors]` clamped to `≥ device.minZoom`. iPhone 16 Pro back: `[0.5, 1, 5]`. Render labels: `0.5×`, `1×`, `5×` (no decimal trail when whole).
3. **Slider must be Reanimated-driven**, not JS-thread state. Reading the SV during drag and writing to it must stay on UI thread for smoothness; only the throttled native `setZoom` call goes to JS thread (same pattern as pinch — extract once, reuse).
4. **Slider visibility** per locked decision (plan §6 Q2 default): hidden by default; appears on pinch start, on lens-button tap, or on slider thumb touch; auto-hides 2000ms after last interaction.
5. **Hide LensPicker** when `(device.zoomLensSwitchFactors.length === 0)` OR `(position === 'front')`. Don't render the component (cleaner than `visible` prop, no layout reservation).
6. **Reuse the throttled-setZoom pattern.** Extract a tiny `useThrottledSetZoom(cameraRef, ms = 16)` util so pinch + slider call the same code path. Saves 30 lines vs duplication.

## Requirements

### Functional

- `<LensPicker>` renders one button per snap point. Tapping snaps zoom SV to the value AND calls `controller.setZoom(value)`. Visual highlight on the currently-active button (the one matching `Math.round(zoom * 10) / 10` against snap points within tolerance).
- `<ZoomSlider>` is a horizontal slider with thumb at current zoom, full-width minus 32pt margin, with notch ticks at each snap point. Drag updates SV continuously + calls throttled `setZoom`. Tap-to-jump on the track. Snap-magnet within ±0.05 of any snap point (no haptic on snap unless user opted in via §6 Q1).
- Both components hidden on `position === 'front'` if only 1 lens (LensPicker) or always show slider on front (digital zoom 1×–device.maxZoom).
- Pinch + slider + LensPicker stay coherent (one SV, all readers update).
- ZoomLevelPill continues to render unchanged.

### Non-Functional

- File size: each new component file ≤ 200 lines.
- No new dependencies (haptic feedback is a separate decision; if §6 Q1 = yes and no haptics lib in deps, defer haptic to a v1.2.1 patch — don't add deps in this phase).
- 60fps slider drag, no JS-thread re-renders during drag (Reanimated `useAnimatedReaction` pattern — same as ZoomLevelPill).

## Architecture

### Data Flow

```
LensPicker tap
    │ writes zoom.value = snapPoint
    │ calls throttledSetZoom(snapPoint)  ← shared util
    ▼
controls.zoom: SharedValue<number>  ◄──── pinch (existing)
    │
    │ readers (UI-thread useAnimatedReaction):
    ├─→ ZoomLevelPill (existing, no change)
    ├─→ LensPicker (highlights active button)
    └─→ ZoomSlider (thumb position + visibility timer)
```

### File Layout

- New: `src/components/camera/lens-picker.tsx`
- New: `src/components/camera/zoom-slider.tsx`
- New: `src/components/camera/use-throttled-set-zoom.ts` (extracted from use-viewfinder-gestures.ts)
- New: `src/components/camera/zoom-snap-points.ts` (pure helper: `getSnapPoints(device): number[]`)
- Edit: `src/components/camera/use-viewfinder-gestures.ts` — replace inline throttle with `useThrottledSetZoom`
- Edit: `src/components/camera/camera-viewfinder.tsx` — add `<LensPicker>` + `<ZoomSlider>` to chrome, accept new prop `device`
- Edit: `src/screens/camera-screen.tsx` — pass `device` through to `<CameraViewfinder>` (already passed; just confirm)

### Component API

```ts
// lens-picker.tsx
interface LensPickerProps {
  device: CameraDevice;
  zoom: SharedValue<number>;
  cameraRef: React.RefObject<SkiaCameraRef | null>;
  position: CameraPositionUI;
  disabled?: boolean;  // dim during recording (mirrors PresetStrip behavior)
}
// Renders nothing if snap points length < 2 OR position === 'front'.

// zoom-slider.tsx
interface ZoomSliderProps {
  device: CameraDevice;
  zoom: SharedValue<number>;
  cameraRef: React.RefObject<SkiaCameraRef | null>;
  visible: SharedValue<boolean>;  // controlled by parent (pinch + lens-pick triggers)
  disabled?: boolean;
}

// use-throttled-set-zoom.ts
function useThrottledSetZoom(
  cameraRef: React.RefObject<SkiaCameraRef | null>,
  intervalMs?: number,  // default 16
): {
  apply: (value: number) => void;       // throttled JS-thread call
  commit: (value: number) => void;      // unthrottled (gesture-end)
};

// zoom-snap-points.ts
function getSnapPoints(device: CameraDevice): number[];  // sorted ascending, deduped
function nearestSnapPoint(value: number, snaps: number[], tolerance?: number): number | null;
```

### Visibility Logic (Slider)

Parent (`CameraViewfinder`) owns a `sliderVisible: SharedValue<boolean>` and a JS-thread timer ref:

- `showSlider()` — sets SV = true, clears existing timer, schedules `hideSlider()` for 2000ms.
- `hideSlider()` — sets SV = false.
- Triggers (call `showSlider()`):
  - Pinch `onStart` (add to existing pinch worklet → `runOnJS(showSlider)`).
  - LensPicker tap.
  - Slider thumb touch (`onPanGestureBegin`).
- Slider's own pan gesture also resets timer on each `onUpdate` so it stays open during drag.

## Related Code Files

### To Create

- `src/components/camera/lens-picker.tsx`
- `src/components/camera/zoom-slider.tsx`
- `src/components/camera/use-throttled-set-zoom.ts`
- `src/components/camera/zoom-snap-points.ts`

### To Modify

- `src/components/camera/use-viewfinder-gestures.ts` — refactor throttle to use new util; add `runOnJS(showSlider)` in pinch onStart.
- `src/components/camera/camera-viewfinder.tsx` — render `<LensPicker>` + `<ZoomSlider>`, own `sliderVisible` SV + show/hide timer, pass `device` down.
- `src/screens/camera-screen.tsx` — confirm `device` prop already passed (it is at line 225); no change expected.

### To Delete

- None.

## Implementation Steps

1. **Extract throttled-setZoom util** (`use-throttled-set-zoom.ts`). Move the `lastZoomCallAtRef` + `applyZoomNative` + `throttledApplyZoom` logic from use-viewfinder-gestures.ts into the new hook. Export `{ apply, commit }`. Update `useViewfinderGestures` to consume it. Verify pinch still works (smoke).
2. **Create `zoom-snap-points.ts`**. Pure functions, no React. Unit-testable.
3. **Create `<LensPicker>`**. ~80 lines. Renders horizontal pill row, active state via `useAnimatedReaction` on the SV (re-render only when nearest snap point changes).
4. **Create `<ZoomSlider>`**. ~150 lines (largest file; consider extracting style if it tips 200). Use `Gesture.Pan()` from react-native-gesture-handler for the thumb. Track snap notches as static `<View>`s positioned by snap-point fraction.
5. **Wire visibility into `CameraViewfinder`**. Add `sliderVisible: SV<boolean>` + `showSlider`/`hideSlider` callbacks. Pass `showSlider` to `useViewfinderGestures` so pinch onStart triggers visibility.
6. **Lay out new chrome**. LensPicker: horizontal strip directly above PresetStrip. Slider: horizontal, between LensPicker and PresetStrip, animated opacity from `sliderVisible`. Verify no overlap with ZoomLevelPill (right side, different lane).
7. **Disabled state during recording**. Pass `disabled={chromeDisabled}` from CameraViewfinder to both new components, matching DimBlock pattern.
8. **Compile-check** (`npx tsc --noEmit`). Fix any type errors. Run app, verify pinch/slider/lens-pick all stay coherent.
9. **Code review** via `code-reviewer` agent.

## Todo List

- [ ] Create `use-throttled-set-zoom.ts`; refactor `use-viewfinder-gestures.ts` to use it.
- [ ] Create `zoom-snap-points.ts` with `getSnapPoints` + `nearestSnapPoint`.
- [ ] Create `lens-picker.tsx`.
- [ ] Create `zoom-slider.tsx`.
- [ ] Add `sliderVisible` SV + show/hide timer to `camera-viewfinder.tsx`.
- [ ] Render `<LensPicker>` + `<ZoomSlider>` in `camera-viewfinder.tsx`.
- [ ] Wire pinch onStart to `showSlider`.
- [ ] Verify all 4 files ≤ 200 lines.
- [ ] `npx tsc --noEmit` clean.
- [ ] On-device smoke: pinch / slider / lens-pick all coherent; recording dims slider + picker.
- [ ] Code-reviewer pass.

## Success Criteria

- Tapping `0.5×` / `1×` / `5×` on iPhone 16 Pro snaps zoom + lens transition is invisible (no flicker).
- Slider drag is smooth (60fps). Notches render at correct fractional positions of `[minZoom, min(maxZoom, 10)]`.
- Pinch + slider + buttons all reflect each other within 1 frame.
- Slider auto-hides 2s after last interaction; reappears on any zoom interaction.
- Front cam: LensPicker absent, slider present and clamped to front device range.
- During recording: both components dimmed + non-interactive (matches existing chrome behavior).
- Each new file ≤ 200 lines; refactor of `use-viewfinder-gestures.ts` does not grow line count.
- `npx tsc --noEmit` passes.

## Risk Assessment

- **R1 (Med):** Slider thumb gesture racing with viewfinder pinch — both use `Gesture.Pan` / `Gesture.Pinch`. The slider's pan is on a sibling view, not the viewfinder, so RNGH should isolate them, but verify on device. Mitigation: use `Gesture.Native()` wrapper if needed; worst case scope slider gesture to its own `GestureDetector` subtree.
- **R2 (Med):** Snap-magnet feels janky if implemented naively (sticks too aggressively). Mitigation: only snap on gesture-end, not during drag — drag is free, release pulls to nearest snap if within ±0.05.
- **R3 (Low):** Visibility timer leak on unmount. Mitigation: standard `useEffect` cleanup with `clearTimeout`, mirror `zoom-level-pill.tsx:63-65` pattern.
- **R4 (Low):** `device.zoomLensSwitchFactors` returns `[]` on some platforms (Android, older iOS). Mitigation: `getSnapPoints` falls back to `[device.minZoom, 1]` (deduped) — ensures LensPicker correctly hides when length < 2.
- **R5 (Low):** `controller.setZoom` queue can backlog under heavy slider drag. Mitigation: 16ms throttle (same as pinch); raise to 33ms if profiler shows backlog.
- **R6 (Med):** Layout collision with existing chrome — ZoomLevelPill is bottom-right at `bottom: SPACING.xxl + 110 + 24` (zoom-level-pill.tsx:86). New slider at similar bottom anchor must not overlap. Mitigation: explicit Y-position math in styles; verify visually.

## Security Considerations

- None. No new permissions, no new IPC, no new persisted data. Pure UI surface over existing camera control APIs already gated by camera permission.

## Next Steps

- Phase-03 verifies on-device behavior + ships.
- If user opted in to haptics (§6 Q1) and expo-haptics is not in deps, file a v1.2.1 follow-up.
- If LensPicker placement (§6 Q3) changes after user feedback, this phase's step 6 is the only thing that needs revisiting.
