# UX Wireframes — Camera Capture w/ Film Filter

**Author:** @UX  **Date:** 2026-04-29 (rev 2026-04-30)  **Target:** iOS only, portrait-locked, dark UI
**Theme tokens:** `src/constants/theme.ts` (`COLORS`, `SPACING`, `BORDER_RADIUS`, `TIMING`)
**Presets:** 7 from `src/constants/presets.ts` (Original + 6 stocks). Strip shows all 7; "Original" is the leftmost identity.

**Rev 2026-04-30:** dropped `@shopify/flash-list` and `lucide-react-native` per @FE spike §7; added 2-retry hint to State 4 per @SEC §7; specced AE/AF lock interaction in State 3/5; confirmed preset thumbnail asset strategy per @PERF §4; appended v1.1 backlog.

Layout reference (iPhone 14, 390x844pt, safe-area top ~47pt, bottom ~34pt). All states share the same skeleton; only the overlay layer differs.

---

## State 1 — First Launch, Permission Not Yet Requested

System permission alert is about to fire. Behind it the screen must NOT look broken.

```
┌──────────────────────────────────────┐  ← status bar (light content)
│                                      │
│        [ BinoCamera logo mark ]      │  ← centered, 64pt, accent (C9A96E)
│                                      │
│                                      │
│                                      │
│                                      │
│         Ready when you are           │  ← textPrimary, 17pt regular
│       Tap allow to start shooting    │  ← textSecondary, 13pt
│                                      │
│                                      │
│                                      │
│                                      │
│                                      │
│   ╔════════════════════════════╗     │  ← system alert overlay (iOS native)
│   ║ "BinoCamera" Would Like    ║     │     not drawn by us
│   ║  to Access the Camera      ║     │
│   ║   [Don't Allow]   [OK]     ║     │
│   ╚════════════════════════════╝     │
│                                      │
│                                      │
└──────────────────────────────────────┘  ← home indicator
```

**Callouts**
- Bg: `COLORS.background` (#0A0A0A) full-bleed.
- Logo: app icon at 64pt centered vertically at ~38% from top, tinted `COLORS.accent`.
- Title `Ready when you are` color `COLORS.textPrimary`, gap `SPACING.sm` to subtitle.
- Subtitle color `COLORS.textSecondary`.
- No interactive controls behind alert — user can't tap-through.

**Edge cases**
- If user backgrounds during alert, on resume re-evaluate `useCameraPermission().hasPermission` and route to either State 2 or State 3.
- `userInterfaceStyle: "dark"` is locked → status bar always light content.

---

## State 2 — Permission Denied (Empty State)

```
┌──────────────────────────────────────┐
│  ✕                                   │  ← close button, 44x44pt tap target
│                                      │     COLORS.textPrimary on transparent
│                                      │
│                                      │
│           ┌──────────┐               │
│           │   📷✕    │               │  ← Skia Path glyph, 56pt
│           └──────────┘               │     stroke COLORS.textSecondary 2pt
│                                      │
│       Camera access is off           │  ← 20pt semibold, textPrimary
│                                      │
│   BinoCamera needs the camera to     │  ← 14pt textSecondary, max-width 280
│   show the live film preview and     │     line-height 1.4
│   capture photos. Turn it on in      │
│   Settings.                          │
│                                      │
│                                      │
│      ┌──────────────────────┐        │  ← primary button, 48pt tall
│      │    Open Settings     │        │     bg COLORS.accent, radius md(12)
│      └──────────────────────┘        │     text #0A0A0A 16pt semibold
│                                      │
│         Use a photo instead          │  ← text-only secondary action
│                                      │     COLORS.textSecondary, 14pt
│                                      │
│                                      │
└──────────────────────────────────────┘
```

**Callouts**
- Container: `COLORS.background`. Vertical center, 280pt max content width.
- Primary CTA → `Linking.openURL('app-settings:')`. Min 44pt, actual 48pt.
- Secondary "Use a photo instead" → routes to existing HomeScreen / picker (graceful fallback per plan R4).
- Top-left close (✕) returns to Home; tap target 44x44 even though glyph is 24pt.

**Edge cases**
- iOS 17+ "Limited Library" applies to Photos, not Camera — denied state copy stays same.
- If user grants from Settings then returns → app foregrounds, re-check `hasPermission`, auto-transition to State 3 with fade `TIMING.normal` (250ms).

---

## State 3 — Live Preview (Primary State)

The screen the user will see 95% of the time. Viewfinder fills full bleed; chrome floats on top with scrim.

```
┌──────────────────────────────────────┐
│ ✕            [Portra 400]      ⚡ ⟳  │  ← top bar 56pt, scrim gradient
│ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │     bg→transparent (top 88pt)
│                                      │
│                                      │
│                                      │
│                                      │
│                                      │
│         [ live preview               │
│           with Skia                  │
│           ColorMatrix                │
│           applied ]                  │
│                                      │
│                                      │
│                                      │
│                                      │
│                                      │
│ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │  ← scrim transparent→bg (bottom 220pt)
│  ┌──┐ ┌──┐ ╔══╗ ┌──┐ ┌──┐ ┌──┐ ┌──┐  │  ← preset strip, 64pt thumbs
│  │OG│ │PT│ ║GD║ │SU│ │HP│ │70│ │CS│  │     selected = accent ring 2pt
│  └──┘ └──┘ ╚══╝ └──┘ └──┘ └──┘ └──┘  │     gap SPACING.sm(8) between
│   Orig  Portra Gold Superia HP5 70s  │  ← 11pt label below selected only
│                                      │
│        ┌────┐    ╭──────╮    ┌────┐  │
│        │ 🖼 │    │  ◯◯  │    │    │  │  ← shutter 76pt, last-thumb 56pt
│        │last│    ╰──────╯    │    │  │     gallery left, future-record right
│        └────┘                └────┘  │     (record slot empty in v1)
│                                      │
└──────────────────────────────────────┘
```

**Top bar (height 56pt, anchored to safe-area-top)**
- Scrim: linear gradient `rgba(10,10,10,0.7)` → transparent over 88pt for contrast on bright scenes.
- Left: `✕` close → Home. 44x44 hit area, 24pt glyph, `COLORS.textPrimary`.
- Center: active preset name pill — `COLORS.surfaceElevated` bg @ 80% opacity, radius `BORDER_RADIUS.full`, 12pt vertical / 16pt horizontal padding, label `COLORS.textPrimary` 13pt semibold. Tappable → snaps preset strip to that preset (no-op if already there) and announces via VoiceOver. Acts as a status badge, not the primary picker (the strip is).
- Right group (gap 16pt): Flash `⚡` (states off/on/auto, glyph swap), Flip cam `⟳`. Each 44x44.

**Preset strip (height 88pt incl. label, anchored 16pt above shutter row)**
- Horizontal `FlatList` with snap-to-center (`snapToInterval = thumbWidth + gap`, `decelerationRate="fast"`, `getItemLayout` required for jank-free snap on 7 cells). FlashList dropped — only 7 cells, virtualization unnecessary; @FE spike §7.
- Each cell: 64x64pt rounded `BORDER_RADIUS.md` thumbnail. Selected gets a 2pt `COLORS.accent` ring + scale 1.08, others scale 1.0 (unselected dimmed `opacity 0.7`).
- Label appears ONLY under selected cell (11pt mono-ish, `COLORS.accent`). Reduces visual noise.
- Drag/swipe to scroll; haptic light tick on snap to a new preset.
- Selecting updates `activePresetMatrix` Reanimated `SharedValue` → Skia frame processor picks it up next frame.

**Shutter row (height ~92pt, bottom-anchored above home indicator with 24pt clearance)**
- Shutter button: 76pt circle, white inner ring 68pt + 4pt `COLORS.background` gap + 76pt `COLORS.textPrimary` outer ring. Press scales to 0.92, releases → flash white overlay `TIMING.fast` (150ms).
- Left slot (last-photo thumb): 56x56pt rounded `BORDER_RADIUS.md`, shows last captured image (if any) or empty `COLORS.surface` placeholder w/ `🖼` glyph. Tap → opens Photos app or in-app Editor (see Open Q #2).
- Right slot: reserved (56x56pt empty). Future video record button. v1 = invisible spacer to keep shutter centered. Don't paint a greyed-out video icon (clutter, raises false expectations).

**Tokens**
- All chrome floats on `COLORS.overlay` scrims; controls themselves use `COLORS.textPrimary` for max legibility on bright outdoor scenes.
- Preset thumbnail bg: see Open Q #3.
- Spacing: page horizontal pad `SPACING.md` (16). Strip+shutter vertical block bottom-anchored at `SPACING.lg` (24) + safe-area-bottom.

**Touch targets**
- Close ✕ : 44x44 (HIG min)
- Flash ⚡ : 44x44
- Flip ⟳ : 44x44
- Preset cell : 64x64 (>44, fine)
- Shutter : 76x76
- Last-photo thumb : 56x56

**Edge cases**
- Front cam mode: viewfinder mirrored (see Open Q #1). Flip button shows subtle `1` micro-rotate animation 250ms ease-out on press.
- Flash unavailable on front cam → glyph dims to `COLORS.textMuted`, button still 44pt but disabled state announces "Flash not available".
- Pinch-to-zoom: pinch anywhere in viewfinder; show transient zoom badge "1.0x"/"2.0x" centered top, 13pt mono, fade out 800ms after last pinch.
- Orientation: portrait locked per `app.json`. If user rotates device, only top-bar glyphs rotate (counter-rotate 90/180/-90, `TIMING.normal`); strip + shutter stay in place.

---

## State 4 — Post-Capture Review

After shutter tap. Captured full-res photo (with preset baked in) shown; user picks next move.

```
┌──────────────────────────────────────┐
│ ✕                              ⋯     │  ← close = discard+back to camera
│                                      │     ⋯ = share sheet (iOS native)
│                                      │
│  ┌────────────────────────────────┐  │
│  │                                │  │
│  │                                │  │
│  │                                │  │
│  │     [ captured photo,          │  │
│  │       full res, fit-contain    │  │
│  │       on COLORS.surface bg ]   │  │
│  │                                │  │
│  │                                │  │
│  │                                │  │
│  │                                │  │
│  └────────────────────────────────┘  │
│                                      │
│        Saved to Photos · Portra 400  │  ← 12pt textSecondary, success ✓ icon
│                                      │
│                                      │
│  ┌─────────┐  ┌─────────┐  ┌──────┐  │
│  │ Retake  │  │  Edit   │  │ Done │  │  ← three actions, 48pt tall
│  └─────────┘  └─────────┘  └──────┘  │
│                                      │
└──────────────────────────────────────┘
```

**Callouts**
- Auto-save happens BEFORE this screen mounts (per plan: write JPEG via expo-file-system → media-library `saveToLibraryAsync` immediately on capture). The "Saved to Photos · Portra 400" line confirms this; no extra "Save" button (would imply not-yet-saved which is wrong).
- Photo container: `COLORS.surface` letterbox bg, photo aspect-fit, padding `SPACING.md`.
- Action row: 3 equal buttons, gap `SPACING.sm`.
  - **Retake** (secondary): bg `COLORS.surface`, border `COLORS.border`, text `COLORS.textPrimary`. Discards (file stays in Photos — user can manually delete from Photos if they hate it; we don't second-guess), pops back to State 3.
  - **Edit** (primary): bg `COLORS.accent`, text `#0A0A0A`. Routes to existing `EditorScreen` with the saved file URI as initial image. Preset adjustments pre-loaded as starting point.
  - **Done**: ghost button, text only `COLORS.textSecondary`. Returns to State 3 with last-photo thumb updated.
- Top-right `⋯` → iOS share sheet for the saved file. Optional polish; remove if it bloats v1.

**Default action: Done (stay on camera).** See Open Q #2 for rationale.

**Edge cases**
- Save failure (out of storage, library access revoked mid-session): replace status line with `⚠ Couldn't save — tap to retry` in `COLORS.error`, retry tap re-runs save pipeline.
- **2-retry hint (per @SEC §7 SEC-FU-4):** track save-retry count in session-scoped state. After **2 consecutive save-failure retries within the same session**, append a 2nd line under the warning: `Check Settings → Photos → BinoCamera.` (40 chars, fits inside the 1-line layout slot at 12pt `COLORS.textSecondary`). Keeps the inline `tap to retry` affordance — hint is additive, not a replacement. Hint clears on next successful save. Subtext line is `accessibilityLabel="Hint: check Settings, Photos, BinoCamera"` so VoiceOver reads it after the warning.
- Hardware back gesture (swipe-down on iPhone X+) = same as Done.
- If capture took >2.5s (per success criteria), show a skeleton state in this screen with a shimmer (`COLORS.shimmer`) on the photo frame until the JPEG finishes writing — users get visual feedback we're not stuck.

---

## State 5 — Tap-to-Focus

Same as State 3 but with a transient focus reticle at the tap point. The reticle is a worklet animation, NOT a re-render of the chrome.

```
┌──────────────────────────────────────┐
│ ✕            [Portra 400]      ⚡ ⟳  │
│ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │
│                                      │
│                                      │
│                                      │
│                                      │
│              ┌─────┐                 │  ← reticle, 72x72pt, accent stroke 1.5pt
│              │  +  │                 │     no fill, corner ticks at 4 corners
│              └─────┘                 │     centered on tap coord
│                                      │
│                                      │
│                                      │
│                                      │
│                                      │
│ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │
│  ┌──┐ ┌──┐ ╔══╗ ┌──┐ ┌──┐ ┌──┐ ┌──┐  │
│  ...                                 │
└──────────────────────────────────────┘
```

**Reticle anim spec (Reanimated 4 worklets)**
1. On tap: spawn reticle at tap coord, scale=1.4, opacity=0.
2. Frame 0–180ms: scale → 1.0, opacity → 1.0, easing `Easing.out(Easing.quad)`.
3. Hold 400ms: scale=1.0, opacity=1.0. (Camera AF lock fires here via `camera.focus({x,y})`.)
4. Fade 400–800ms: opacity → 0, easing `Easing.linear`.
5. Total: ~800ms. After that the worklet unmounts the reticle.

**Token usage**
- Stroke: `COLORS.accent` 1.5pt.
- 4 corner-tick brackets, not a full square (cleaner, matches viewfinder aesthetic).
- "+" crosshair in center, 12pt, same accent.

**Edge cases**
- Tapping in the bottom-strip zone (preset strip / shutter / thumbs) does NOT trigger focus — those are control regions. Use `Gesture.Tap()` from gesture-handler scoped to the viewfinder area only.
- Tap during in-flight focus: cancel old reticle, spawn new at new coord (debounced 50ms to swallow accidental double-taps).
- Pinch overrides tap: if user is pinch-zooming, suppress focus tap until pinch ends.

### State 5b — AE/AF Lock (long-press on viewfinder) — v1 IN-SCOPE

Long-press gesture (>=500ms hold) on viewfinder area locks both auto-exposure AND auto-focus at the press coord. Per @QA TC-S3 + @RA Q3, this ships in v1.

**Visual sequence**
1. On `Gesture.LongPress().minDuration(500)` recognized: spawn reticle at touch coord (same anim spec as State 5 short-tap, but skip the fade-out at 800ms).
2. Reticle pulses 2x: scale 1.0 → 1.08 → 1.0 → 1.08 → 1.0 over 800ms total (`Easing.inOut(Easing.quad)`), opacity stays 1.0.
3. After pulse settles, reticle stays solid at 1.0/1.0 with `COLORS.accent` stroke.
4. Concurrently fade in **"AE/AF Locked" pill** anchored 32pt below status-bar top (i.e., immediately under the top-controls scrim, centered horizontally).
   - Pill: `COLORS.accent` bg @ 90% opacity, radius `BORDER_RADIUS.full`, padding 12pt H / 6pt V, label `"AE/AF Locked"` 12pt semibold `#0A0A0A` (dark text on accent, ratio ~9:1).
   - Fade: opacity 0→1 over 200ms `TIMING.fast`.
5. Native call: `camera.focus({x, y})` + `setExposureCompensation` lock equivalent (vision-camera 5: pass `{x,y}` to focus and rely on continuous-AE lock semantics; @FE confirm exact API).
6. Haptic: `Haptics.notificationAsync(Success)` once on lock-acquired.

**Release**
- Tap anywhere on the viewfinder (NOT in bottom-strip) → release lock.
- Reticle fades out 200ms; pill fades out 150ms; native call to clear focus/exposure mode.
- Haptic: `Haptics.selectionAsync()` on release.

**Edge cases**
- Switching cameras (flip) auto-releases lock; pill fades out before flip anim starts.
- Capture (shutter tap) does NOT release the lock — photographer may want to re-shoot the same locked exposure.
- If user tries to long-press in the bottom-strip zone, it does NOT lock — same `Gesture.LongPress()` is scoped to the viewfinder gesture handler only, identical to short-tap scoping.
- VoiceOver: pill has `accessibilityLabel="Auto exposure and auto focus locked"`, `accessibilityRole="text"`, announces on appearance. Release is announced via `AccessibilityInfo.announceForAccessibility("Lock released")`.

**Out-of-scope alternative considered:** AE-only lock (no AF) via separate gesture — deferred to v1.1, single combined lock is simpler.

---

## Component Inventory

New under `src/components/camera/`:

| Component | Icon glyph | Impl hint | Purpose |
|---|---|---|---|
| `CameraViewfinder` | n/a | wraps vision-camera `<Camera>` + `useSkiaFrameProcessor` | Live preview surface. Owns frame processor, gesture detector for tap/pinch/long-press. |
| `TopControlsBar` | close `✕`, flash `⚡`, flip `⟳` (all Skia Path) | new | Close, preset-name pill, flash, flip, AE/AF-lock pill anchor. Anchored to safe-area top; renders scrim. |
| `PresetStrip` | n/a | `FlatList` horizontal w/ `snapToInterval` + **`getItemLayout`** | Horizontal snap list of 7 preset cells. Owns selection state via Reanimated SharedValue. **No virtualization library — 7 cells fit on screen, FlatList overhead negligible. `getItemLayout` is REQUIRED for snap performance (avoids onLayout measure pass per cell).** |
| `PresetThumbnail` | n/a | reuses `Skia` from `@shopify/react-native-skia` | One cell. Renders single shared sample image with the preset's ColorMatrix baked in. See Open Q #3. |
| `ShutterButton` | inner ring (Skia circle, no glyph) | new | 76pt circle w/ press anim + flash overlay. Fires haptic + capture. |
| `LastPhotoThumb` | placeholder `🖼` (Skia Path) when empty | new tiny | 56pt last-capture preview; tap routes per Open Q #2. |
| `PermissionEmptyState` | camera-off mark (Skia Path glyph, 56pt) | new | State 2 view. Standalone, no camera mount. |
| `PostCaptureReview` | `⋯` (Skia Path) for share, `⚠` for error (Skia Path) | reuses `ImageViewer` if it exists in EditorScreen — check | State 4 modal/screen. |
| `FocusReticle` | crosshair `+` + 4 corner ticks (Skia primitives) | new, Reanimated-worklet | State 5 + 5b anim layer. |
| `ZoomBadge` | n/a (text only) | new tiny | Transient "2.0x" pill during pinch. |
| `LockBadge` | n/a (text only) | new tiny | "AE/AF Locked" pill for State 5b. |

### Icon strategy (rev 2026-04-30) — **Skia `Path` glyphs**

@FE spike §7 dropped `lucide-react-native` from the dep list. UX picks **Skia `Path` glyphs rendered inline** as the v1 icon strategy. Trade-offs evaluated:

| Option | Verdict | Why |
|---|---|---|
| **Skia `Path` glyphs (chosen)** | ✅ | Already have `@shopify/react-native-skia` 1.12.4 in stack. Zero new dep. Single render path = same Skia surface as the viewfinder filter, no separate icon font/SVG runtime. Vector-crisp at any scale. ~6 glyphs needed (close, flash off/on/auto, flip, grid, share, warn, camera-off, gallery placeholder) — each is a 4–10 segment SVG path baked into TS const. ~2–4 KB total source weight. |
| SF Symbols via `expo-symbols` | rejected | Adds a new dep (~1–2 MB native binary) just for icons. Weight-aware + iOS-native is nice but we already have Skia. SF Symbols glyph metrics also don't match our 24pt design grid 1:1 — would need per-icon offset tweaks. |
| Inline unicode (`⚡ ⊞ ✕ ⟳`) | partial fallback | Used in wireframe ASCII. Cannot match design language: emoji rendering varies by iOS version, no stroke control, no animation. Acceptable for `🖼` empty-thumb placeholder + `⋯` share + `⚠` warn (where exact rendering doesn't matter), unacceptable for primary chrome (close/flash/flip/grid). |

**Hybrid resolution:** primary chrome glyphs (close ✕, flash ⚡, flip ⟳, focus +, lock pill, optional grid ⊞) = Skia `Path`. Decorative/secondary glyphs (`🖼` empty thumb, `⋯` share, `⚠` warn, `📷✕` denied state) = either Skia `Path` OR unicode depending on @FE preference — these are tertiary surfaces where consistency w/ system rendering is fine.

**Path source:** @FE to add `src/constants/icon-paths.ts` exporting `{ close, flashOff, flashOn, flashAuto, flip, focusReticle, grid }` SVG path-data strings. Stroke widths set per-icon (typ 1.5–2pt). Render via `<Canvas>` containing `<Path path={...} style="stroke" strokeWidth={2} color={...} />` inside each icon button.

**VoiceOver impact: NONE.** All `accessibilityLabel` strings in the Accessibility table below are textual descriptions ("Close camera", "Flash, currently on", etc.) and do not reference any icon library. VoiceOver reads the label, not the rendered glyph. Confirmed unchanged.

**Reuse audit needed (FE):** check `src/components/` for existing `Button` primitive, `IconButton`, `ScrimGradient`. If absent, the camera components ship their own minimal versions (don't block on extracting shared primitives in v1).

---

## Motion & Haptics

| Trigger | Haptic | Anim |
|---|---|---|
| Preset snap (new preset selected) | `Haptics.selectionAsync()` | Strip cell scale 1.0→1.08 200ms `Easing.out(Easing.quad)`, label crossfade 150ms |
| Shutter tap | `Haptics.impactAsync(Heavy)` on press, `notificationAsync(Success)` on save | Press scale 0.92 (80ms in) → release 1.0 (120ms spring), white flash overlay opacity 0→0.6→0 over 200ms |
| Tap-to-focus | `Haptics.selectionAsync()` | See State 5 reticle anim spec |
| Long-press AE/AF lock acquired | `Haptics.notificationAsync(Success)` | Reticle pulse 2x (800ms) + lock pill fade-in 200ms |
| AE/AF lock released | `Haptics.selectionAsync()` | Reticle fade 200ms + pill fade 150ms |
| Flip cam | `Haptics.impactAsync(Light)` | 180deg flip on viewfinder, 350ms `Easing.inOut(Easing.cubic)`. Hide preview briefly (black) at 50% mark to mask format swap. |
| Flash toggle | `Haptics.selectionAsync()` | Glyph swap with 100ms crossfade |
| Capture saved | `Haptics.notificationAsync(Success)` | Last-photo thumb cross-fades from old→new 250ms |
| Permission denied → granted | none | State 2 → State 3 fade 250ms (`TIMING.normal`) |
| Capture latency >2s | none | Shutter shows spinner ring overlay (rotating `COLORS.accent` arc 1s loop) |

**Easing:** prefer `Easing.out(Easing.quad)` for entrances, `Easing.in(Easing.quad)` for exits, `Easing.inOut(Easing.cubic)` for transforms. All durations from `TIMING` tokens (`fast`/`normal`/`slow`).

**Reduce Motion:** if `AccessibilityInfo.isReduceMotionEnabled() === true`, replace scale/spring anims with instant state changes (opacity-only crossfades). Reticle still appears but skips scale, just fades 200ms.

---

## Accessibility

**VoiceOver labels (English; all strings localizable later)**

| Element | `accessibilityLabel` | `accessibilityHint` | `accessibilityRole` |
|---|---|---|---|
| Close ✕ | "Close camera" | "Returns to home" | `button` |
| Flash button | "Flash, currently {off/on/auto}" | "Toggles flash mode" | `button` |
| Flip button | "Switch camera" | "Switches between front and back camera" | `button` |
| Preset name pill | "Active preset: {name}" | "" | `text` |
| Preset strip | "Film preset selector" | "Swipe left or right to choose a preset" | `adjustable` |
| Each preset cell | "{Preset name}, {selected/not selected}" | "Double tap to apply" | `button` |
| Shutter | "Take photo with {preset}" | "Captures a photo and saves it to your library" | `button` |
| Last-photo thumb | "Most recent photo" | "Double tap to open" | `button` |
| Viewfinder area | "Camera viewfinder" | "Double tap to focus, pinch to zoom" | `image` (live) |
| Focus reticle | (none — decorative; `accessibilityElementsHidden = true`) | | |
| AE/AF lock pill | "Auto exposure and auto focus locked" | "Tap viewfinder to release" | `text` |
| Retake / Edit / Done | "Retake" / "Edit photo" / "Done" | match action | `button` |

**Contrast**
- Top bar glyphs sit on a 70% black scrim (`rgba(10,10,10,0.7)` → transparent gradient). With glyphs at `COLORS.textPrimary` (#F0EDE8), contrast vs scrim midpoint = 14:1 → passes WCAG AA Large + AAA Normal.
- Preset name pill: `COLORS.surfaceElevated` @ 80% opacity bg + textPrimary text → ratio ~9:1, passes AA.
- WITHOUT scrim (against bright sky/snow scenes): contrast can drop below 3:1. The scrim is non-negotiable. Even if user pref is `Increase Contrast`, keep the scrim AND add a 0.5pt `COLORS.border` outline on glyphs.
- Bottom strip area sits on `transparent → COLORS.background` 220pt gradient → bottom of screen is fully solid for legibility of preset thumbs and labels.

**Hit targets:** every interactive element ≥ 44x44 (HIG min). Preset cells are 64. Smaller-looking glyphs (close, flash, flip at 24pt) pad to 44x44 invisible hit area.

**Dynamic Type:** preset name pill, action button labels, and status lines respect `accessibilityFontScale` up to a cap of 1.4x (above that, line break or truncate gracefully — never push controls off-screen).

**Audio cues:** capture plays the system shutter sound (iOS forces this in some regions/locales — don't fight it, leverage as audio confirmation for visually-impaired users).

---

## Open UX Questions — Resolutions & Asks

### Q1. Front-cam mirroring — RESOLVED (industry default)
**Decision:** Preview MIRRORED, saved photo UN-MIRRORED.
- Rationale: matches iOS Camera, Snapchat, Instagram. Users expect their reflection to behave like a mirror in the viewfinder, but expect text/scenes in the saved photo to read correctly (not mirrored).
- Impl: vision-camera `<Camera isMirrored>` for preview; `takePhoto()` returns un-mirrored by default — confirm in spike.
- @SEC: no privacy implication, just pixel orientation.

### Q2. Post-capture default — RESOLVED (stay on camera)
**Decision:** After shutter, briefly show State 4 review screen with "Done" as the **default/dismiss-on-swipe-down** action; auto-save fires immediately so the user can keep shooting in <1s if they hit Done. Edit is the deliberate, opt-in path.
- Rationale: photographers shooting a roll want momentum; force-routing into Editor breaks the flow. Editor is one tap away.
- Tradeoff: adds a brief modal between shots. Mitigation: review screen is optional via a settings toggle in v1.1 ("Review captures: on/off"); v1 ships with review ON.
- Alternative considered: skip State 4 entirely and just show a flash + thumb update. Rejected because we want explicit confirmation of save (Photos permission edge cases) and a discoverable Edit path.
- @FE: open the review screen as a presented modal with `presentationStyle: 'fullScreen'` so swipe-down dismiss = Done.

### Q3. Preset thumbnail rendering — RESOLVED (single shared sample, runtime ColorMatrix)
**Decision:** v1 = ONE shared sample JPEG at `assets/preset-sample.jpg` rendered in Skia with each of the 7 presets' ColorMatrix applied at runtime per cell. **No per-preset pre-baked thumbnails are bundled.** Each `<PresetThumbnail>` renders the same source image into a 64×64pt `<Canvas>` with its preset's `<ColorMatrix matrix={...}/>`, snapshot once on mount, memoized by `presetId`.

**Asset spec — confirmed against @PERF §4 budget (rev 2026-04-30):**
- Path: `assets/preset-sample.jpg`
- Dimensions: **1024×1024**
- Encoding: **JPEG q0.85**
- File size: **<=400 KB** (hard fail >800 KB per @PERF G3-equivalent)
- License: CC0 (public domain or equivalent)
- Content: must contain skin tones + greens + sky + neutral grey patch in one frame (Macbeth-ish scene works) so all 6 film stocks visibly differentiate against Original.

**Rationale:**
- Live per-cell frame processing on 7 cells × 30fps is a 7x cost on the GPU → tanks the main viewfinder fps. Hard no.
- One shared decoded surface (decoded once, reused 7x) → 7 Skia ColorMatrix snapshots @ 64×64pt × 3x density = ~150 KB each = ~1 MB resident. Within @PERF §2 thumbnail budget (<=8 MB w/ source decode).
- Single source image conveys "what does this preset DO" perfectly without per-preset asset duplication. 7 pre-baked thumbnails would be 7× the asset weight (~2.8 MB) AND require re-export every time a preset matrix tweaks.
- Alternative (deferred to v1.1): a single live thumb of CURRENT viewfinder feed processed through each preset, virtualized to only the 3 visible cells. Worth it only if user feedback complains the static sample doesn't show the actual scene. Defer.

**Impl:** `<PresetThumbnail presetId={...} />` looks up matrix via `buildColorMatrix(presetAdjustments[presetId])`, renders `<Image source={require('assets/preset-sample.jpg')} />` inside `<Canvas>` w/ `<ColorMatrix matrix={...}/>` filter, snapshots once on mount, memo on presetId. Source image decoded once at app start, shared across all 7 cells via Skia `Image` ref.

**@FE / asset sourcing action:** acquire CC0 image meeting spec. Recommend sourcing from Unsplash (CC0 since 2022 license change) or Pexels. If acquisition blocks P3, ship with a placeholder solid swatch and flag — but UX Q3 visual differentiation depends on the real sample.

### New flag for the user (acting PM) — needs a call before @FE starts P4
- **F1.** Settings entry point: NO settings sheet in v1 (resolved). All user toggles (review on/off, EXIF strip, HEIC/JPEG final-output) are v1.1 — see Appendix A backlog.
- **F2.** Last-photo thumb tap behavior: NO in-app gallery in v1 (resolved). Defaulting to "open in Photos app via deep link" (zero in-app code).
- **F3.** Grid overlay (rule of thirds) — NOT in v1 (resolved per locked decision). Deferred to v1.1.

---

## Appendix A — v1.1 Backlog

UX items deferred from v1 implicitly grew once @FE/@SEC/@PERF dependency cuts settled. Tracked here for v1.1 planning; none block v1 ship.

**Settings sheet (State 6 — to be wireframed)** is the umbrella for: (1) **Review captures: on / off** — toggle whether State 4 modal appears post-shutter or whether we skip straight back to viewfinder w/ flash + thumb-update only. Default ON in v1. (2) **EXIF strip: off / on** — privacy-conscious users who don't want any EXIF (datetime, camera model, exposure data) in saved files; default OFF preserves the photographer-friendly metadata @SEC §3.1 already specced. (3) **Save format: JPEG / HEIC** — final-output codec choice per @FE §4.4; default JPEG q0.92 in v1, HEIC for users wanting ~50% smaller library footprint. Beyond Settings, three additional UX polish items belong in v1.1: (a) **dual-permission-denied dead-end fallback** (@SEC SEC-FU-3) — when both Camera AND Photos perms are denied, show a unified empty state on Home with a single "Camera + Photos disabled — open Settings" CTA instead of the current chained-alert dead-end; (b) **Limited Library re-prompt** — if user grants Photos as "Limited Library" instead of full add, surface a one-time inline prompt explaining why "Add Photos Only" works better for save-to-library (eliminates the iOS "Add To Album" sheet appearing on every save); (c) **Live-preview preset thumbnails** (UX Q3 alternative) — replace the static sample image with a live processed thumb of the current viewfinder feed, virtualized to only the 3 on-screen cells, gated behind a device-tier check so iPhone 12 mini stays on the static sample. These six items collectively define a coherent v1.1 "polish + privacy + power-user" release.

---

## Unresolved Questions (rev 2026-04-30)

1. **Tertiary-glyph rendering choice** (`🖼` empty thumb / `⋯` share / `⚠` warn / `📷✕` denied state): UX leaves the unicode-vs-Skia-Path call to @FE since these are tertiary surfaces. If @FE wants strict consistency w/ primary chrome, all become Skia `Path` and `src/constants/icon-paths.ts` grows by 4 entries. No PM input needed.
2. **Sample image acquisition**: who sources the CC0 1024×1024 JPEG (skin/greens/sky/neutral)? PM call — defaults to @FE during P3, but if PM has a preferred image we should commit it sooner.
3. **AE/AF lock release on flip-cam**: speccing auto-release when user switches cameras assumes lock state is camera-position-scoped. Confirm w/ @FE that vision-camera 5 doesn't preserve focus state across `useCameraDevice('back') → ('front')`. If it does, we need an explicit clear call.
4. **2-retry hint counter scope**: session-scoped counter — does "session" mean app-foreground-active (cleared on background) or app-process-lifetime (cleared on cold-start)? UX prefers foreground-active so a user who fixes Settings mid-session and returns gets a fresh trial. @FE confirm implementation hook.
5. **Lock pill VoiceOver announce timing**: when reticle pulses 800ms before lock confirms, do we announce "AE/AF Locked" at gesture-start (premature) or after pulse settles (more accurate, ~800ms latency). Recommend latter; @QA validate VO flow.
