# QA Test Plan — Live Camera Capture with Film Filter

**Author:** @QA   **Date:** 2026-04-30   **Status:** Draft, parallel with @RA acceptance criteria
**Plan ref:** `plans/20260429-1430-camera-capture-with-film-filter/plan.md` §6 success criteria, R3 visual regression
**UX ref:** `reports/ux-camera-wireframes.md` (States 1–5, motion + a11y tables)
**SA ref:** `reports/sa-camera-library-decision.md` §4 R3 invariant

---

## 0. Scope / Out of Scope

### In Scope
- iOS device matrix (3 models x 3 OS versions = 9 cells)
- UX States 1–5 functional + edge cases
- Permission matrix: Camera (granted/denied/revoked) + Photos (granted/denied/Limited Library iOS 17+/revoked)
- Visual regression: preview-vs-capture parity, R3 delta-E <=5
- Performance: 30 fps preview floor, <2.5s capture-to-saved, memory growth over sustained capture
- Accessibility: VoiceOver labels, Dynamic Type, Reduce Motion, contrast on bright outdoor scenes
- Negative regression guard: video / RAW / Settings screen / in-app gallery NOT shipped

### Out of Scope (deferred / not in v1)
- Android device matrix (iOS-only v1 per plan §3)
- Video recording, RAW capture (Won't list, plan §2)
- Settings screen UI (deferred v1.1)
- In-app gallery (Photos deep-link only)
- Localization beyond English (UX a11y table marks "all strings localizable later")
- Manual ISO / shutter / exposure-comp controls
- Burst mode, timer, cloud sync

---

## 1. Device Matrix

| Device | Perf tier | iOS 15.1 (floor) | Current iOS (assume 17.x at run) | Latest +1 minor (assume 17.x+1 / 18.0 beta if shipping) |
|---|---|---|---|---|
| iPhone 12 mini | Low — perf floor (A14, 4 GB) | TC-DM-01 | TC-DM-02 | TC-DM-03 |
| iPhone 14 | Mid (A15, 6 GB) | TC-DM-04 | TC-DM-05 | TC-DM-06 |
| iPhone 15 Pro | Top (A17 Pro, 8 GB) | TC-DM-07 | TC-DM-08 | TC-DM-09 |

**Matrix run protocol (per cell):**
- Run smoke pass (TC-S-01..06) + perf gates (TC-PERF-01..04) + R3 visual regression (TC-VR-01..04).
- Full functional pass (all UX-state cases) only on (12 mini, current iOS) + (15 Pro, current iOS) — those are the bookends.
- Mid cells (14 / older OS / +1 OS) get smoke + perf + permission-edge subset.
- Document each cell in `/qa-results/<device>-<os>/` with screen recordings + tail of console.

**OS version notes:**
- iOS 15.1 is the deployment-target floor (SA memo §5). Confirm app launches and camera mounts.
- "Latest +1 minor" pinned to whatever is GA / public-beta the day of the matrix run; record exact build (e.g. 17.6.1, 18.0b3).
- Limited Library is iOS 17+ only — TC-PERM-08 only valid on iOS 17.x and newer cells.

---

## 2. Test Cases — UX States 1–5

Mapping UX wireframe states 1:1, all enumerated edge cases included.

### State 1 — First Launch, Permission Not Yet Requested

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S1-01 | Cold launch shows pre-permission scaffold | Fresh install, launch app | Logo 64pt centered ~38% from top, "Ready when you are" textPrimary 17pt, subtitle textSecondary, system camera permission alert fires | P0 |
| TC-S1-02 | Status bar light content under dark UI | TC-S1-01 then observe status bar | Status bar uses light content (white glyphs); no broken/clipped layout behind alert | P1 |
| TC-S1-03 | No interactive controls behind alert | TC-S1-01, attempt to tap behind alert | Alert blocks all input; no tap-through registers | P1 |
| TC-S1-04 | **Edge: background-during-permission-alert** | Trigger alert, swipe to home before tapping, return to app | App resumes, re-evaluates `useCameraPermission().hasPermission`; routes to State 2 (denied) or State 3 (granted) based on what user chose post-resume; never stuck on State 1 | P0 |
| TC-S1-05 | Backgrounding without choosing | Trigger alert, swipe home, return without responding | iOS may re-show alert OR app foregrounds with permission still `notDetermined`; in both cases camera does not mount until decision; no crash | P1 |

### State 2 — Permission Denied (Empty State)

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S2-01 | Tap "Don't Allow" lands on State 2 | TC-S1-01 + tap Don't Allow | CameraOff icon 56pt, "Camera access is off" 20pt semibold, body copy <=280pt width, "Open Settings" primary CTA accent bg, "Use a photo instead" secondary text | P0 |
| TC-S2-02 | "Open Settings" deep-links iOS Settings app | TC-S2-01 + tap Open Settings | iOS Settings opens at app's permission pane (`app-settings:`) | P0 |
| TC-S2-03 | "Use a photo instead" routes to Home/picker | TC-S2-01 + tap secondary | Returns to existing HomeScreen with picker accessible (graceful fallback per R4) | P1 |
| TC-S2-04 | Close (✕) returns to Home | TC-S2-01 + tap ✕ | Pops to Home; ✕ has 44x44 hit area even though glyph is 24pt | P1 |
| TC-S2-05 | **Edge: grant-from-Settings round-trip** | TC-S2-02, toggle Camera ON in Settings, return to app | App foregrounds, re-checks `hasPermission`; auto-transition State 2 → State 3 with fade `TIMING.normal` (250ms); no manual reload required | P0 |
| TC-S2-06 | Edge: revoke-from-Settings round-trip | App in State 3, swipe to Settings, toggle Camera OFF, return | App foregrounds, detects revoked permission, routes to State 2 without crash | P0 |
| TC-S2-07 | Edge: iOS 17+ Limited Library has NO effect on Camera denied copy | Deny camera, then deny Photos but pick Limited Library | State 2 copy stays Camera-only; Limited Library is Photos-scoped per UX callout | P1 |

### State 3 — Live Preview (Primary)

#### Top bar (3-1)

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S3-01 | Close ✕ returns Home, discards no captures | State 3 + tap ✕ | Pops to Home; previously saved photos remain in Photos library | P1 |
| TC-S3-02 | Preset name pill reflects selection | Swipe strip to "Kodak Gold" | Pill text updates to "Kodak Gold"; surfaceElevated bg @ 80% opacity, radius full, text 13pt semibold | P1 |
| TC-S3-03 | Preset pill tap snaps strip to active preset (no-op if same) | Tap pill | Strip stays put; VoiceOver announces "Active preset: {name}" | P2 |
| TC-S3-04 | Flash off/on/auto cycle (rear cam) | Tap flash glyph 3x | States cycle off → on → auto → off; glyph swaps with 100ms crossfade; haptic `selectionAsync` each tap | P1 |
| TC-S3-05 | **Edge: front-cam flash dim/disabled** | Flip to front cam, observe flash glyph | Glyph dims to `COLORS.textMuted`, button still 44pt; tap announces "Flash not available" via VoiceOver and is no-op (no haptic, no state change) | P1 |
| TC-S3-06 | Flip cam button | Tap ⟳ | 180deg flip anim 350ms `Easing.inOut(Easing.cubic)`; preview briefly black at 50% mark to mask format swap; haptic `impactAsync(Light)`; front cam preview is mirrored | P0 |
| TC-S3-07 | Grid overlay toggle (4th glyph) | Tap grid icon in top bar | 3x3 rule-of-thirds overlay toggles; lines = 2pt textPrimary @ 30% opacity | P2 |

#### Preset strip (3-2)

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S3-10 | All 7 presets render in strip with thumbnails | Open camera, scroll strip | Original (identity, leftmost) + 6 stocks. Each cell 64x64pt, rounded `BORDER_RADIUS.md`, thumbnail = pre-baked sample image with that preset's ColorMatrix applied | P0 |
| TC-S3-11 | Selected cell has accent ring + scale | Swipe to a preset | Selected: 2pt accent ring, scale 1.08; others scale 1.0 opacity 0.7 | P1 |
| TC-S3-12 | Snap-to-center on swipe | Swipe gently | `snapToInterval` = thumbWidth + gap; cell snaps centered | P1 |
| TC-S3-13 | Label appears only under selected cell | Observe scrolling | Label under selected cell only, 11pt accent | P2 |
| TC-S3-14 | Haptic light tick on snap to NEW preset | Swipe to new preset | `Haptics.selectionAsync()` fires once per snap; not on no-op snap | P2 |
| TC-S3-15 | Selecting preset updates preview within 1 frame | Swipe + observe viewfinder | `activePresetMatrix` SharedValue updates; next frame applies new matrix; visible color shift within ~33ms (1 frame at 30fps) | P0 |

#### Shutter row (3-3)

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S3-20 | Shutter button geometry | Inspect | 76pt circle, white inner 68pt + 4pt bg gap + 76pt textPrimary outer ring | P1 |
| TC-S3-21 | Shutter press anim + haptic | Tap shutter | Press scales 0.92 80ms in → spring 1.0 120ms; white flash overlay 0→0.6→0 over 200ms; `Haptics.impactAsync(Heavy)` on press, `notificationAsync(Success)` on save | P0 |
| TC-S3-22 | Shutter triggers capture pipeline | Tap shutter on State 3 | `camera.takePhoto({flash, qualityPrioritization:'speed'})` called; photo path returned; routes to State 4 | P0 |
| TC-S3-23 | Last-photo thumb 56x56pt updates after capture | Capture once | Thumb cross-fades old→new 250ms; shows captured image | P1 |
| TC-S3-24 | Last-photo thumb tap deep-links to Photos | Tap thumb | Opens iOS Photos app at most-recent shot (Photos deep-link, no in-app gallery) | P1 |
| TC-S3-25 | Right slot is invisible spacer (no greyed video icon) | Inspect right of shutter | 56x56pt empty placeholder; NO greyed video glyph painted | P2 |

#### Gestures + viewfinder edge cases (3-4)

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S3-30 | Pinch-to-zoom shows transient zoom badge | Pinch in viewfinder | Badge "1.0x"/"2.0x" centered top, 13pt mono, fades 800ms after last pinch | P1 |
| TC-S3-31 | Pinch range respects camera format | Pinch out / in | Zoom factor clamped to device's `minZoom`/`maxZoom`; no crash at extremes | P1 |
| TC-S3-32 | **Edge: pinch-during-tap (gesture priority)** | Start pinch, then tap viewfinder mid-pinch | Tap suppressed while pinch active; focus reticle does NOT fire; once pinch ends, tap is allowed again. Pinch overrides tap per UX State 5 edge cases | P0 |
| TC-S3-33 | **Edge: orientation rotation glyph counter-rotate** | Rotate device portrait → landscape → upside-down → portrait | App stays portrait-locked (per `app.json`); only top-bar glyphs counter-rotate (90/180/-90) over `TIMING.normal` (250ms); strip + shutter stay in place; no layout reflow | P1 |
| TC-S3-34 | **Edge: hardware back gesture from State 3** | Swipe-down from top of screen / system back gesture | iPhone X+ home swipe = system home; in-app there is no Android-style back, so gesture defaults to OS; no crash, no half-state; on re-entry, camera re-mounts at State 3 | P1 |

### State 4 — Post-Capture Review

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S4-01 | State 4 mounts as fullScreen modal after capture | Tap shutter | Presented modal `presentationStyle: 'fullScreen'`; swipe-down dismiss = Done | P0 |
| TC-S4-02 | Auto-save fires BEFORE State 4 mounts | Tap shutter, observe Photos | Photo already in Photos library by time State 4 paints; "Saved to Photos · {preset}" status line + ✓ icon | P0 |
| TC-S4-03 | Photo letterboxed on `COLORS.surface` | Inspect State 4 | Aspect-fit, padding `SPACING.md`, surface bg | P2 |
| TC-S4-04 | Retake → State 3, photo stays in Photos | Capture, tap Retake | Pops back to State 3; saved photo NOT auto-deleted (we don't second-guess); user can manually delete from Photos | P1 |
| TC-S4-05 | Edit → routes to existing EditorScreen with file URI | Capture, tap Edit | EditorScreen mounts with saved file URI as initial image; preset adjustments pre-loaded | P0 |
| TC-S4-06 | Done → State 3 with thumb updated | Capture, tap Done | Modal dismisses to State 3; last-photo thumb shows new capture | P0 |
| TC-S4-07 | Share sheet (⋯) opens iOS share | Capture, tap ⋯ | iOS native share sheet for saved file URL | P2 |
| TC-S4-08 | **Edge: save failure mid-session (out of storage / library revoked)** | Fill device near-full or revoke Photos mid-session, capture | Status line replaced with `⚠ Couldn't save — tap to retry` in `COLORS.error`; tap-to-retry re-runs save pipeline; no crash | P0 |
| TC-S4-09 | **Edge: capture >2.5s shimmer state** | Trigger slow capture (low-end device, large format) | State 4 shows skeleton frame with shimmer (`COLORS.shimmer`) over photo until JPEG write completes; shutter shows spinner ring overlay (rotating accent arc 1s loop) per motion table | P1 |
| TC-S4-10 | **Edge: hardware back gesture = Done** | Capture, swipe-down on iPhone X+ | Same behavior as Done button; modal dismisses, last-photo thumb updates | P1 |
| TC-S4-11 | Close ✕ from State 4 = discard+back to camera | Capture, tap ✕ | Returns to State 3; saved file remains in Photos (no in-app delete) | P1 |

### State 5 — Tap-to-Focus

| ID | Scenario | Steps | Expected | Priority |
|---|---|---|---|---|
| TC-S5-01 | Tap viewfinder spawns reticle at coord | Tap inside viewfinder | Reticle 72x72pt, accent stroke 1.5pt, no fill, 4 corner ticks + center crosshair; centered on tap | P0 |
| TC-S5-02 | Reticle anim spec timing | Single tap, observe with screen capture | Frame 0–180ms: scale 1.4→1.0 + opacity 0→1 (`Easing.out(Easing.quad)`); hold 400ms; fade 400–800ms opacity 1→0 (`Easing.linear`); total ~800ms; reticle unmounts after | P1 |
| TC-S5-03 | AF lock fires during reticle hold | Tap on a near subject then a far subject | `camera.focus({x,y})` triggers AF; preview snaps focus to tap region | P0 |
| TC-S5-04 | Haptic on tap-to-focus | Tap | `Haptics.selectionAsync()` fires | P2 |
| TC-S5-05 | Edge: tap in bottom strip zone does NOT focus | Tap on shutter row / preset strip | No reticle, no focus call; gesture-handler scopes `Gesture.Tap()` to viewfinder area only | P0 |
| TC-S5-06 | Edge: rapid double-tap (debounced 50ms) | Double-tap quickly | Old reticle cancelled, new reticle spawns at new coord; debounced to swallow accidental doubles | P1 |
| TC-S5-07 | AE/AF lock long-press (v1 polish, may defer to v1.1) | 500ms long-press in viewfinder | If shipped: reticle pulses (scale 1.0↔1.05 every 600ms); "AE/AF LOCK" 11pt accent label appears; persists until tap elsewhere. If deferred: long-press behaves as single tap | P2 |
| TC-S5-08 | Pinch overrides tap (cross-ref TC-S3-32) | Start pinch, attempt tap | Tap suppressed during pinch | P0 |

---

## 3. Permission Matrix Tests

Both Camera and Photos. Test runs ordered to avoid state pollution (use Settings reset between).

| ID | Scenario | Camera | Photos | Expected | Priority |
|---|---|---|---|---|---|
| TC-PERM-01 | Both granted (happy path) | Granted | Granted (Full) | State 3 mounts; capture saves to library; no fallback UI | P0 |
| TC-PERM-02 | Camera denied | Denied | n/a | State 2 (Camera) shown; "Open Settings" + "Use a photo instead" actions; camera does NOT mount | P0 |
| TC-PERM-03 | Camera granted, Photos denied | Granted | Denied | State 3 mounts; on shutter tap, save fails → State 4 shows `⚠ Couldn't save — tap to retry` (TC-S4-08) | P0 |
| TC-PERM-04 | **iOS 17+ Limited Library** (Photos scoped) | Granted | Limited (user picks 0 photos) | State 3 mounts; capture: `expo-media-library.saveToLibraryAsync` should still WRITE (limited library blocks reads, not writes); confirm save success path; if vendor blocks writes too, show retry CTA | P0 |
| TC-PERM-05 | iOS 17+ Limited Library — selected photos non-empty | Granted | Limited (user picks 5 photos) | Same as TC-PERM-04 — write succeeds; last-photo thumb may not preview if read scope blocked, fall back to placeholder glyph | P1 |
| TC-PERM-06 | Mid-session Camera revoke | Granted → revoke via Settings while in State 3 | Granted | App foregrounds, detects revoke, routes to State 2; preview disposed cleanly; no zombie frame processor | P0 |
| TC-PERM-07 | Mid-session Photos revoke | Granted | Granted → revoke mid-session | Next capture's save fails → TC-S4-08 retry path; no crash | P0 |
| TC-PERM-08 | Mid-session Photos downgrade Full → Limited | Granted | Full → Limited (iOS 17+) | App handles transition; future writes still succeed (writes to Photos under Limited still work via `addAssetsToAlbumAsync` semantics); last-photo thumb may go placeholder | P1 |
| TC-PERM-09 | First launch deny then immediate background | Pending → Don't Allow → background | n/a | Cross-ref TC-S1-04; on resume, lands on State 2, not stuck | P1 |
| TC-PERM-10 | Permission re-prompt does NOT re-fire after denial | Cold start after denial | n/a | iOS does not re-prompt; State 2 shown directly without alert | P1 |
| TC-PERM-11 | Settings round-trip: Camera Off → On | Off in Settings → app → Settings → On → app | n/a | Cross-ref TC-S2-05; auto-transition State 2 → State 3 with 250ms fade | P0 |

---

## 4. Visual Regression Suite (R3 — Preview ↔ Capture delta-E)

**Goal:** R3 invariant from SA memo §4 — ensure `buildColorMatrix(adj)` applied to live preview and to captured JPEG produces visually identical output within delta-E <=5.

### 4.1 Fixture Scene

A controlled, reproducible target. Two options stacked (use both):

1. **Macbeth ColorChecker chart** (24-patch, X-Rite or print) — gold standard for delta-E sampling. 6 patches sampled: skin (light + dark), neutral grey, blue sky, foliage green, red.
2. **Synthetic SDR test card** rendered on a calibrated iPad held in frame — fallback for runs without physical chart. Patches: 100% white, 18% grey, 0% black, R/G/B primaries, skin tone, sky blue.

**Lighting:** flat, diffuse, 5500K daylight LED panel; chart at 45 degrees to camera, no specular hotspots.
**Distance:** chart fills middle 60% of frame; preview and capture composed identically.
**Mount:** tripod or fixed rig; device locked in landscape adapter for stable framing (still capturing portrait per `app.json` lock — chart oriented to fill portrait crop).

### 4.2 Sampling Protocol

For each preset (7 total) on each device cell that runs visual regression:

1. Mount device on tripod, frame chart with chart-fill ratio = 60%.
2. Wait for AE/WB to stabilize (5 seconds idle on State 3).
3. Lock focus + exposure on neutral grey patch (long-press if shipped, else single tap).
4. **Preview sample:** capture screen recording for 2 seconds; export 5 evenly-sampled frames (at 0, 500, 1000, 1500, 2000ms); for each frame, sample 5x5px median at each chart patch coord; average across the 5 frames per patch.
5. **Capture sample:** tap shutter; pull saved JPEG from Photos via Image Capture / dev tooling.
6. For each chart patch (6 patches), sample 5x5px median in the JPEG at the matching coord.
7. Compute delta-E 2000 between (preview-avg patch) and (capture patch) in CIELAB — use `colour-science` Python lib or equivalent.
8. Pass: max delta-E across 6 patches <=5.0; mean <=2.5.
9. Log: per-preset, per-device, per-patch delta-E to `/qa-results/visual-regression/<device>-<os>-<preset>.csv`.

### 4.3 Test Cases

| ID | Scenario | Patches | Threshold | Priority |
|---|---|---|---|---|
| TC-VR-01 | Original (identity matrix) preview vs capture | 6 | max delta-E <=5, mean <=2.5 | P0 |
| TC-VR-02 | Portra 400 preview vs capture | 6 | max delta-E <=5, mean <=2.5 | P0 |
| TC-VR-03 | Kodak Gold preview vs capture | 6 | max delta-E <=5, mean <=2.5 | P0 |
| TC-VR-04 | Ilford HP5 (B&W) preview vs capture | 6 (luma-only) | max delta-E <=5, mean <=2.5 | P0 |
| TC-VR-05 | Superia preview vs capture | 6 | max delta-E <=5, mean <=2.5 | P1 |
| TC-VR-06 | 70s preview vs capture | 6 | max delta-E <=5, mean <=2.5 | P1 |
| TC-VR-07 | Cinestill (or 7th preset) preview vs capture | 6 | max delta-E <=5, mean <=2.5 | P1 |
| TC-VR-08 | Cross-resolution invariance | Compare 720p preview ROI vs 12MP capture downsampled to same px count | max delta-E <=5 | P1 |
| TC-VR-09 | Preset switch mid-session (no leak) | Capture A with Portra, switch to Gold, capture B; B must use Gold matrix not Portra | exact matrix match (matrix snapshot ===) | P0 |
| TC-VR-10 | Front-cam preview mirrored, save un-mirrored | Capture with text-bearing fixture | Preview mirrored visually; saved JPEG reads correctly (un-mirrored) | P0 |

**Pass gate (per plan §6):** R3 = "Filter applied in capture is visually within delta-E 5 of preview." All TC-VR-01..04 must pass on every device cell to ship; VR-05..10 are P1 should-pass.

---

## 5. Accessibility Tests

### 5.1 VoiceOver Label Audit

Match UX a11y table verbatim. Every label + hint + role tested.

| ID | Element | Label/Hint/Role | Priority |
|---|---|---|---|
| TC-A11Y-01 | Close ✕ | "Close camera" / "Returns to home" / `button` | P1 |
| TC-A11Y-02 | Flash | "Flash, currently {off/on/auto}" / "Toggles flash mode" / `button`; state announced changes | P1 |
| TC-A11Y-03 | Flip | "Switch camera" / "Switches between front and back camera" / `button` | P1 |
| TC-A11Y-04 | Preset name pill | "Active preset: {name}" / "" / `text` | P1 |
| TC-A11Y-05 | Preset strip container | "Film preset selector" / "Swipe left or right to choose a preset" / `adjustable`; arrow swipe gestures advance/retreat | P1 |
| TC-A11Y-06 | Each preset cell | "{Preset name}, {selected/not selected}" / "Double tap to apply" / `button` | P1 |
| TC-A11Y-07 | Shutter | "Take photo with {preset}" / "Captures a photo and saves it to your library" / `button` | P1 |
| TC-A11Y-08 | Last-photo thumb | "Most recent photo" / "Double tap to open" / `button` | P1 |
| TC-A11Y-09 | Viewfinder | "Camera viewfinder" / "Double tap to focus, pinch to zoom" / `image` (live) | P1 |
| TC-A11Y-10 | Focus reticle | `accessibilityElementsHidden = true`; not focusable | P2 |
| TC-A11Y-11 | Retake / Edit / Done | "Retake" / "Edit photo" / "Done"; role `button` | P1 |
| TC-A11Y-12 | "Open Settings" CTA (State 2) | role `button`, label "Open Settings", hint announces destination | P1 |
| TC-A11Y-13 | Limited-Library / save-failure error line | Announced via `accessibilityLiveRegion` (or iOS equivalent `accessibilityNotification`) when error appears | P1 |

### 5.2 Dynamic Type (cap 1.4x)

| ID | Scenario | Expected | Priority |
|---|---|---|---|
| TC-A11Y-20 | Set system text size to largest non-accessibility (1.0x → 1.4x) | Preset name pill, action buttons, status lines scale up to cap; line-break or truncate gracefully — no controls pushed off-screen | P1 |
| TC-A11Y-21 | Set accessibility text size (above 1.4x) | App caps at 1.4x; further scaling clamped; layout stable | P1 |
| TC-A11Y-22 | State 4 action row at 1.4x | Retake/Edit/Done buttons remain tappable; either grow vertically or stack; never overlap | P1 |
| TC-A11Y-23 | State 2 body copy at 1.4x | 280pt max-width content scales; no horizontal scroll | P2 |

### 5.3 Reduce Motion (opacity-only)

| ID | Scenario | Expected | Priority |
|---|---|---|---|
| TC-A11Y-30 | `AccessibilityInfo.isReduceMotionEnabled() === true`, preset snap | Strip selection: no scale, no spring; opacity-only crossfade between cells | P1 |
| TC-A11Y-31 | Reduce Motion + shutter press | No scale 0.92, no spring; instant flash overlay opacity 0→0.6→0 (opacity-only); haptic still fires | P1 |
| TC-A11Y-32 | Reduce Motion + flip cam | No 180deg rotate; instant cut between front/back with opacity crossfade | P1 |
| TC-A11Y-33 | Reduce Motion + focus reticle | Reticle still appears, skips scale, just fades 200ms | P1 |
| TC-A11Y-34 | Reduce Motion + State 2 → State 3 transition | Opacity crossfade (already opacity-only by spec) | P2 |
| TC-A11Y-35 | Reduce Motion + orientation glyph counter-rotate | Glyphs snap to new orientation instantly; no rotate anim | P2 |

### 5.4 Contrast (bright outdoor scenes)

Per UX contrast section: scrim is non-negotiable. Test on bright sky/snow scenes.

| ID | Scenario | Expected | Priority |
|---|---|---|---|
| TC-A11Y-40 | Top-bar glyph contrast on bright sky scene | Glyphs `COLORS.textPrimary` on 70% black scrim → measured ratio >=4.5:1 (WCAG AA Normal); UX claim is 14:1 | P1 |
| TC-A11Y-41 | Preset name pill contrast | textPrimary on `COLORS.surfaceElevated` @ 80% opacity → ratio >=4.5:1; UX claim ~9:1 | P1 |
| TC-A11Y-42 | Preset strip labels on bottom gradient | textSecondary/accent labels on transparent→bg gradient → ratio >=4.5:1 (lower edge solid) | P1 |
| TC-A11Y-43 | Increase Contrast pref enabled | Scrim retained; 0.5pt `COLORS.border` outline added to glyphs per UX | P2 |
| TC-A11Y-44 | "Couldn't save" error line in State 4 | `COLORS.error` text on surface bg → ratio >=4.5:1 | P1 |

### 5.5 Hit Targets

| ID | Scenario | Expected | Priority |
|---|---|---|---|
| TC-A11Y-50 | All interactive elements >=44x44pt | Audit close, flash, flip, preset cells (64), shutter (76), thumb (56); 24pt glyphs pad to 44x44 invisible hit area | P0 |

---

## 6. Performance Tests

Tied to plan §6 success criteria. Numeric thresholds will be confirmed by @PERF; current targets sourced from plan §6 + UX motion table.

| ID | Scenario | Threshold | Method | Priority |
|---|---|---|---|---|
| TC-PERF-01 | Live preview fps with active filter (iPhone 12 mini) | >=30 fps sustained 60s; 24 fps absolute floor | `enableFpsGraph` in dev build; XCode FPS counter; record 60s session | P0 |
| TC-PERF-02 | Live preview fps (iPhone 14, 15 Pro) | >=30 fps sustained; expect 60 fps capable on 15 Pro | Same as TC-PERF-01 | P1 |
| TC-PERF-03 | Capture-to-saved latency | <2.5s from shutter tap to "Saved to Photos" status line on iPhone 12 mini at 12 MP JPEG | Instrument timestamps in capture pipeline; log `shutter_tap_ts → save_done_ts`; run 20 captures, p95 must meet threshold | P0 |
| TC-PERF-04 | Memory growth over 50 consecutive captures | RSS growth <=50 MB over baseline; no monotonic leak slope; native heap (Skia surfaces) released after each capture | XCode Instruments Allocations; capture every 3s for 50 iterations; record start/mid/end RSS | P0 |
| TC-PERF-05 | Memory peak during single capture | Peak <=300 MB on iPhone 12 mini (4 GB device, conservative) | Instruments Allocations; spike during `Skia.Surface.Make` + JPEG encode | P1 |
| TC-PERF-06 | Cold start to State 3 ready | <=2.0s on iPhone 12 mini (first launch with permission already granted); <=3.5s on first cold launch ever | `App.tsx` mount timestamp → `Camera.isActive` confirmed | P1 |
| TC-PERF-07 | Preset switch latency (matrix update propagation) | <=33ms (1 frame at 30fps) from cell snap to viewfinder color change | Frame-by-frame capture; cross-ref TC-S3-15 | P1 |
| TC-PERF-08 | Frame processor stall under thermal pressure | Sustain 30 fps for 5 min in warm enclosure (CPU throttle); allow degradation to 24 fps but no crash | Run 5-min loop; XCode thermal state = `serious` acceptable, `critical` is fail | P2 |
| TC-PERF-09 | Battery drain over 10-min session | <=15% drain on iPhone 12 mini full charge | Battery widget delta over 10 min of mixed capture + preview | P2 |
| TC-PERF-10 | Bundle size / IPA cold-start delta | Numeric cap from @PERF (TBD); flag any regression vs baseline | `xcrun altool` size report or ipa unzip; compare pre/post vision-camera install | P2 |

> **NOTE — @RA dependency:** TC-PERF-03 (2.5s), TC-PERF-04 (50 MB), TC-PERF-05 (300 MB), TC-PERF-06 (2s/3.5s), TC-PERF-07 (33ms), TC-PERF-09 (15%), TC-PERF-10 (cap TBD) currently use UX/plan inferred numbers. **@RA will lock final numeric thresholds in `reports/ra-acceptance-criteria.md`.** QA will refresh these once @RA lands.

---

## 7. Negative / Regression-Guard Tests

Confirm v1 ships WITHOUT v2 features (scope guard).

| ID | Scenario | Expected | Priority |
|---|---|---|---|
| TC-NEG-01 | No video recording surface | Inspect UI: no record button, no long-press-to-record, no `recordAsync` call paths reachable. Right slot in shutter row is invisible spacer per TC-S3-25 | P1 |
| TC-NEG-02 | No RAW capture option | Inspect: no RAW toggle in any UI; `takePhoto` configured for JPEG (or HEIC, @FE call), never RAW | P1 |
| TC-NEG-03 | No Settings screen | Search nav stack: no Settings route; no settings glyph in top bar (only flash, flip, grid). Review-on/off toggle NOT present (deferred v1.1) | P1 |
| TC-NEG-04 | No in-app gallery | Last-photo thumb deep-links to iOS Photos app only; tapping does NOT mount an in-app gallery view | P1 |
| TC-NEG-05 | No EXIF GPS leakage | Saved JPEG EXIF has no GPS block (vision-camera config plugin `enableLocation: false`). Verify with `exiftool` on saved file | P0 (security cross-ref @SEC) |
| TC-NEG-06 | No microphone permission requested | First launch never prompts for mic; Info.plist has no `NSMicrophoneUsageDescription` | P1 |
| TC-NEG-07 | No preview frames leave device | Network monitor (Charles Proxy) during 60s preview + 5 captures → zero outbound traffic with image payload | P0 (cross-ref @SEC) |
| TC-NEG-08 | No burst mode | Rapid shutter taps queue serially or coalesce; never trigger burst capture API | P2 |
| TC-NEG-09 | No timer UI | No 3s/10s timer button visible | P2 |
| TC-NEG-10 | No exposure-comp slider | Inspect UI: no exposure slider | P2 |

---

## 8. Test Priority + Ship Gate

Gate per plan §6: **0 P0 bugs, <=3 P1 bugs.**

### P0 — Must-pass (blocks ship)

- All State 1–5 P0 cases (TC-S1-01, S1-04, S2-01, S2-02, S2-05, S2-06, S3-06, S3-10, S3-15, S3-21, S3-22, S3-32, S4-01, S4-02, S4-05, S4-06, S4-08, S5-01, S5-03, S5-05, S5-08)
- All permission matrix P0 cases (TC-PERM-01..04, 06, 07, 11)
- All visual regression P0 (TC-VR-01..04, 09, 10)
- A11y hit targets (TC-A11Y-50)
- Performance P0 (TC-PERF-01, 03, 04)
- Negative regression P0 (TC-NEG-05, 07)

### P1 — Should-pass (<=3 fails allowed at ship)

- State edge cases (S1-02, S1-03, S1-05, S2-03, S2-04, S2-07, S3-01..05, S3-07, S3-11, S3-12, S3-15, S3-23, S3-24, S3-30, S3-31, S3-33, S3-34, S4-04, S4-09, S4-10, S4-11, S5-02, S5-03, S5-06)
- Permission edge (PERM-05, 08, 09, 10)
- Visual regression VR-05..08
- A11y labels + Dynamic Type + Reduce Motion + contrast (most A11Y-XX)
- Perf P1 (PERF-02, 05, 06, 07)
- Negative P1 (NEG-01..04, 06)

### P2 — Nice-to-pass (cosmetic / polish)

- TC-S3-03, S3-13, S3-14, S3-25, S4-03, S4-07, S5-04, S5-07
- A11Y-10, A11Y-23, A11Y-34, A11Y-35, A11Y-43
- PERF-08, 09, 10
- NEG-08, 09, 10

---

## 9. Test Execution Plan

| Phase | Scope | Owner | Blocks |
|---|---|---|---|
| Pre-flight | Smoke pass on @FE spike build (P1 frame-processor build) | @QA | @FE P2 sign-off |
| Wave 1 | UX States 1–3 + permission matrix on (12 mini, current iOS) | @QA | @FE P3 |
| Wave 2 | UX States 4–5 + capture pipeline + visual regression P0 | @QA | @FE P4 |
| Wave 3 | Full device matrix (9 cells), perf gates, a11y audit | @QA | Ship |
| Wave 4 | Negative regression + @SEC cross-checks | @QA + @SEC | Ship |

---

## 10. Bug Reporting Template

Filed to @PM with the following fields. Severity per QA persona table.

```
BUG-NNN: <title>
- Severity: SEV-1 / SEV-2 / SEV-3 / SEV-4
- Priority: P0 / P1 / P2
- Test ID: TC-XXX
- Device: <model + iOS version>
- Build: <git sha>
- Steps to reproduce: 1...2...3...
- Expected: ...
- Actual: ...
- Repro rate: X/Y
- Attachments: screen recording + console log
- Cross-ref: @PERF / @SEC / @RA / @FE if applicable
```

---

## 11. Dependency on @RA Acceptance Criteria

@RA is running in parallel and will publish `reports/ra-acceptance-criteria.md` with locked numeric thresholds. **Cases that need refresh once @RA lands:**

- **Capture latency budget (TC-PERF-03):** plan §6 says <2.5s — confirm whether @RA will tighten (e.g. <2.0s on 15 Pro) or define p50/p95/p99 split.
- **Memory growth budget (TC-PERF-04, 05):** 50 MB / 300 MB are QA-inferred; @RA + @PERF must lock.
- **Cold-start budget (TC-PERF-06):** 2.0s / 3.5s inferred; @RA owns final.
- **Preset switch latency (TC-PERF-07):** 33ms = 1 frame at 30fps; @RA may set tighter or per-tier.
- **Bundle size cap (TC-PERF-10):** unset; @PERF + @RA to define.
- **Limited Library write semantics (TC-PERM-04):** @RA + @SEC to confirm whether v1 must support write under Limited or escalate to denied path.
- **Battery budget (TC-PERF-09):** 15% / 10 min is rough; @RA may scope or drop.
- **fps floor on 15.1 / 12 mini (TC-PERF-01):** plan §6 = 30 fps target with 24 fps floor; @RA to formalize the conditional (e.g. "30 fps median, 24 fps p99 floor").
- **delta-E threshold (TC-VR-01..07):** plan §6 = <=5; @RA to confirm whether mean <=2.5 sub-threshold sticks.

QA will sweep this table after `ra-acceptance-criteria.md` lands, refresh cases, and re-issue this plan as `qa-test-plan.md` v2 with no breaking ID changes.

---

## 12. Unresolved Questions

1. **Limited Library write path** — does `expo-media-library.saveToLibraryAsync` succeed under iOS 17+ Limited Library when user picked 0 photos? @FE spike + @SEC review needed before TC-PERM-04 can finalize expected behavior.
2. **HEIC vs JPEG output (plan Open Q5)** — if @FE picks HEIC, visual regression sampling tooling must support HEIC decode (Skia 1.12 does; Python `colour-science` may need PIL+pillow-heif). Not blocking, flag it.
3. **Long-press AE/AF lock (TC-S5-07)** — UX flagged as v1 polish that may defer to v1.1. Need decision before declaring TC-S5-07 P2 vs cut.
4. **7th preset name** — UX strip shows 7 cells (Original + 6) but plan/UX naming is loose ("Original, Portra, Gold, Superia, HP5, 70s, CS"). Confirm canonical names with @FE / `src/constants/presets.ts`.
5. **Front-cam un-mirrored save verification** — relies on `vision-camera` `takePhoto()` un-mirrored default; @FE spike must confirm in TC-VR-10. If vendor mirrors saved photo, QA must extend regression suite.
6. **Orientation rotation glyph (TC-S3-33)** — UX says portrait-locked but glyphs counter-rotate. Confirm @FE plans to use `DeviceMotion` or `OrientationLocker` for this; affects test method (forced orientation in simulator does not always trigger).
7. **State 4 share sheet (⋯)** — UX flagged as "optional polish; remove if it bloats v1." If cut, remove TC-S4-07 from P2 and TC-A11Y-X from share-sheet a11y check.
8. **Reduce Motion crossfade duration** — UX says "opacity-only crossfades" but no duration; assume `TIMING.normal` (250ms). Confirm with @UX.
9. **Visual regression chart procurement** — Macbeth ColorChecker physical chart (~$80) or print? Or rely on synthetic iPad fixture only? PM call.
10. **Test environment for iOS 15.1** — iPhone 12 mini originally shipped with iOS 14.2; sourcing a 12 mini stuck on 15.1 (no auto-update past) requires either restoring an old IPSW or holding a dev device offline. Logistics flag for matrix completeness.
