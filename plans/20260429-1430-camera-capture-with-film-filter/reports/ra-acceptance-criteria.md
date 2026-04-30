# RA Acceptance Criteria — Live Camera Capture w/ Film Filter

**Author:** @RA  **Date:** 2026-04-30  **Status:** Final, locked for QA test plan mapping
**Source docs:** `plan.md` (§2 MoSCoW, §3 phases, §6 success), `reports/sa-camera-library-decision.md` (§4 invariants, §6 spikes), `reports/ux-camera-wireframes.md` (5 states + a11y + motion + Q1/Q7)

---

## 0. Global Numeric Thresholds (Apply to All Phases)

| Metric | Target | Floor | Source |
|---|---|---|---|
| Preview fps (active filter, iPhone 12 mini) | >=30 fps sustained 60s | >=24 fps sustained | plan §6, SA §6.1 |
| Capture-to-saved latency (12 MP JPEG) | <2.5s end-to-end | <3.5s on iPhone 12 mini | plan §6 |
| Preview vs capture color drift | delta-E <=5 (Macbeth chart, fixed lighting) | delta-E <=8 outliers | plan §6, SA §4 (R3) |
| P0 bugs at v1 ship | 0 | 0 | plan §6 |
| P1 bugs at v1 ship | <=3 | <=3 | plan §6 |
| Cold start to viewfinder live | <1.5s on iPhone 12 mini | <2.5s | derived (UX State 1 → 3) |
| Permission grant → preview re-attach (round-trip from Settings) | <=`TIMING.normal` (250ms) | <=500ms | UX State 2 edge case |
| Min iOS deployment target | 15.1 | 15.1 hard floor | SA §5 |
| IPA bundle size delta vs pre-vision-camera | <=15 MB | <=25 MB | SA §6.4 (PERF to confirm) |

---

## 1. P1 — Camera Library Integration

**Owner:** @FE  **Tag:** `[P1]`  **Effort:** M  **Plan ref:** §3 row P1

### User Stories

| ID | Story | Priority | Module |
|---|---|---|---|
| US-P1-01 | As a photographer, I want to launch BinoCamera and reach the camera screen, so I can start shooting without setup | M | App shell + nav |
| US-P1-02 | As a photographer, I want a live camera feed (no filter yet) on iPhone 15.1+, so I know the hardware path works | M | `<CameraScreen />` |
| US-P1-03 | As a privacy-conscious user, I want a clear iOS permission prompt with branded copy, so I trust what the app does | M | `Info.plist` + perms |

### Acceptance Criteria

**AC-P1-01: Cocoapods + prebuild succeed [Owner: @FE]**
- Given a clean checkout on macOS w/ Xcode 15.4+
- When dev runs `yarn install && npx expo prebuild --platform ios --clean && cd ios && pod install`
- Then exit code 0, `Podfile.lock` lists `VisionCamera 5.0.8`, `VisionCameraSkia 5.0.8`, `VisionCameraWorklets 5.0.8`, `NitroModules 0.35.6`, `NitroImage 0.14.0`
- And `ios/Podfile` deployment target = `15.1` (no regression from pre-vision-camera state)

**AC-P1-02: package.json peer deps satisfied [Owner: @FE]**
- Given `package.json` lists vision-camera 5.0.8 + skia + worklets at exactly 5.0.8 each
- When `expo install --check` runs
- Then no peer-dep WARN on `react-native-worklets`, `@shopify/react-native-skia`, `react-native-reanimated`, `react-native-nitro-modules`
- Edge case: if peer warns on `react-native-worklets`, bump to 0.9.x and rerun (per SA §6.3)

**AC-P1-03: Info.plist contains camera string [Owner: @FE + @SEC]**
- Given `app.json` `ios.infoPlist.NSCameraUsageDescription` = `"BinoCamera uses the camera to capture photos with film filters."`
- When prebuild runs and Xcode reads `ios/BinoCamera/Info.plist`
- Then key `NSCameraUsageDescription` exists with that exact string
- And NO `NSMicrophoneUsageDescription` key present (video deferred to v2 — would be PII over-ask)
- And `app.json` plugin block contains `["react-native-vision-camera", { enableMicrophonePermission: false, enableLocation: false }]`

**AC-P1-04: Blank `<CameraScreen />` renders live feed [Owner: @FE]**
- Given user has granted camera permission on a physical iPhone (12 mini, 14, or 15 Pro)
- When user navigates Home → Camera
- Then live (un-filtered) rear-camera preview is visible within 1.5s of route mount
- And no red-screen, no `Camera not initialized`, no `device is null` console error
- Edge case: if `useCameraDevice('back')` returns null (simulator), screen shows fallback "Camera not available" string instead of crashing

**AC-P1-05: Min-OS gate enforced [Owner: @FE]**
- Given a device on iOS 15.0 or below (TestFlight rejects automatically; verify in App Store Connect "Compatibility" section)
- When the user attempts install
- Then App Store reports "Requires iOS 15.1 or later"
- Edge case: dev builds on iOS 14 simulator must fail at archive time, not silently ship

### MoSCoW Matrix (P1)

| Feature | M/S/C/W | Rationale |
|---|---|---|
| vision-camera 5.0.8 install | M | Decided in SA memo, only frame-processor path |
| Info.plist `NSCameraUsageDescription` | M | App Store reject without it |
| Min iOS 15.1 | M | Matches Expo SDK 54 baseline |
| `<Camera>` blank live feed working | M | Gate for P2 frame processor |
| Microphone permission string | W | Defer until video v2 (over-ask = privacy red flag) |
| Android prebuild | W | iOS only v1 (plan §1 scope lock) |

---

## 2. P2 — Real-Time Filter Pipeline

**Owner:** @FE + @PERF  **Tag:** `[P2]`  **Effort:** L  **Plan ref:** §3 row P2

### User Stories

| ID | Story | Priority | Module |
|---|---|---|---|
| US-P2-01 | As a film-aesthetic fan, I want the live preview to show my selected film look in real time, so I can frame the shot with intent | M | `useSkiaFrameProcessor` |
| US-P2-02 | As a user, I want to swipe through 7 presets and see the look change instantly, so it feels like browsing a film roll | M | `PresetStrip` + SharedValue |
| US-P2-03 | As a user on an older iPhone, I want the preview to stay smooth (no juddering), so I can trust the app for daily use | M | Perf budget |

### Acceptance Criteria

**AC-P2-01: Skia frame processor sustains 30 fps target / 24 fps floor [Owner: @FE + @PERF]**
- Given an iPhone 12 mini (SA §6.1 designated lowest target) running release build
- When `<Camera frameProcessor={skiaFrameProcessor}>` is mounted with active Portra 400 ColorMatrix for 60s under fixed lighting
- Then `enableFpsGraph` (DEV) and PERF instrumentation (release) report median fps >=30, p95 fps >=24
- And no frame drops >150ms (perceived hitch)
- Edge case: thermal throttle after 5 min sustained — must still hold 24 fps floor; below that, log warning but do not crash

**AC-P2-02: ColorMatrix is single source of truth [Owner: @FE]**
- Given `src/services/colorMatrix.ts` exposes `buildColorMatrix(adj)` returning a 20-number array
- When preview frame processor reads the matrix via Reanimated `SharedValue`
- Then the matrix used for preview is byte-identical to the matrix the capture pipeline (P3) will use
- And NO duplicate matrix construction logic exists in the camera codepath (DRY — SA §4 invariant)
- Edge case: if `buildColorMatrix` throws on malformed adj, frame processor falls back to identity matrix (no preview crash)

**AC-P2-03: Preset switch updates preview within 1 frame [Owner: @FE]**
- Given user is on State 3 with Portra 400 active
- When user taps Kodak Gold cell in `PresetStrip`
- Then `activePresetMatrix` SharedValue mutates within 16ms
- And the next rendered preview frame uses Kodak Gold matrix (visual change <=33ms / 1 frame at 30fps)
- And haptic `selectionAsync` fires (UX motion table)
- Edge case: rapid swipe through 7 presets in <500ms — last-selected wins, no stuck intermediate state

**AC-P2-04: Identity preset is no-op [Owner: @FE]**
- Given `Original` preset is selected
- When frame processor runs
- Then ColorMatrix used = identity (1,0,0,0,0, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,1,0)
- And visual output equals raw camera feed (delta-E <=2 between processed and bypass paths)

**AC-P2-05: Memory budget respected [Owner: @PERF]**
- Given preview running 5 min with frequent preset switches (every 3s)
- When Xcode Instruments measures peak resident memory
- Then peak <300 MB (Nitro + Skia + RN baseline + frame buffers)
- And no monotonic growth >10 MB/min (leak indicator)

### MoSCoW Matrix (P2)

| Feature | M/S/C/W | Rationale |
|---|---|---|
| `useSkiaFrameProcessor` w/ ColorMatrix | M | Core USP: real-time filtered preview |
| 7-preset strip (FlashList or FlatList) | M | UX State 3 fundamental |
| 30 fps target / 24 fps floor | M | Plan §6 gate |
| Reanimated SharedValue for matrix | M | Worklet-safe; SA invariant |
| FPS graph in DEV | S | Debug aid, not user-facing |
| HDR / low-light boost | C | vision-camera supports; defer to v1.1 |
| Live preset thumbnails | W | Per-cell frame processing tanks fps; UX Q3 deferred to v1.1 |

---

## 3. P3 — Capture + Bake Filter into Full-Res

**Owner:** @FE  **Tag:** `[P3]`  **Effort:** M  **Plan ref:** §3 row P3

### User Stories

| ID | Story | Priority | Module |
|---|---|---|---|
| US-P3-01 | As a user, I want to tap the shutter and have the captured photo look exactly like the preview, so WYSIWYG holds | M | Capture pipeline |
| US-P3-02 | As a user, I want my photo saved to my iOS Photos library automatically, so I don't lose shots | M | `expo-media-library` |
| US-P3-03 | As a user, I want capture to feel instant (<2.5s), so I don't miss the next moment | M | Perf |

### Acceptance Criteria

**AC-P3-01: Preview-vs-capture color parity (delta-E <=5) [Owner: @FE + @QA]**
- Given a Macbeth chart (or fixed-light flat scene) framed on iPhone 12 mini
- And Portra 400 preset active
- When user captures the photo via shutter
- Then comparing on-screen preview pixel sample (24-patch ROI) vs corresponding patches in saved JPEG yields delta-E <=5 mean, <=8 max
- And SAME `buildColorMatrix(adj)` matrix used in preview frame processor AND in capture-side Skia surface (SA §4 invariant)
- Edge case: AWB drift between preview format and photo format — if delta-E >5 observed, lock WB on capture (SA §4 fallback)

**AC-P3-02: Capture-to-saved <2.5s [Owner: @FE]**
- Given iPhone 12 mini, 12 MP rear cam, Portra 400 active
- When shutter tap fires
- Then time from tap-down to `MediaLibrary.saveToLibraryAsync` resolved <=2.5s (p50), <=3.5s (p95)
- And State 4 review modal mounts within 300ms of save resolution
- Edge case: if capture exceeds 2s, shutter button shows spinner ring (UX motion table); if exceeds 3.5s, log perf warning

**AC-P3-03: Full-res JPEG saved with EXIF [Owner: @FE + @SEC]**
- Given user captures with default settings
- When file lands in iOS Photos
- Then JPEG resolution = sensor full-res (e.g., 4032x3024 on iPhone 12 mini)
- And EXIF preserved: timestamp, camera model, focal length, exposure
- And EXIF GPS field is **stripped** (SA §5 `enableLocation: false`; @SEC review)
- And quality factor = 0.92 (per SA §4 sketch)
- Edge case: HEIC vs JPEG default — v1 = JPEG (resolves SA §6.5 open Q for v1; HEIC deferred)

**AC-P3-04: Non-destructive — no double bake [Owner: @FE]**
- Given saved JPEG file
- When file is opened later in EditorScreen
- Then no preset is auto-applied on top (image already has filter baked in once, not twice)
- And `presetId` of capture-time filter is stored as metadata (sidecar JSON or PhotoKit asset attribute) for Editor to display "Originally shot with Portra 400"

**AC-P3-05: Save failure handled gracefully [Owner: @FE]**
- Given Photos library access revoked mid-session OR device storage full
- When user taps shutter
- Then State 4 status line replaced with `⚠ Couldn't save — tap to retry` in `COLORS.error` (UX State 4 edge case)
- And tap-to-retry re-runs save pipeline (file already exists in app sandbox — re-attempt save only)
- And no app crash, no silent data loss

### MoSCoW Matrix (P3)

| Feature | M/S/C/W | Rationale |
|---|---|---|
| Full-res JPEG capture w/ baked filter | M | Core deliverable |
| `saveToLibraryAsync` save-to-Photos | M | UX State 4 contract |
| EXIF preserved minus GPS | M | Privacy default, plan R4 |
| State 4 review modal | M | UX Q8 resolved |
| Auto-save before review mount | M | UX State 4 callout |
| HEIC capture | C | Smaller files but v1 = JPEG only (defer) |
| RAW capture | W | Plan §2 explicit Won't |
| Burst mode | W | Plan §2 explicit Won't |

---

## 4. P4 — UX Polish

**Owner:** @UX → @FE  **Tag:** `[P4]`  **Effort:** M  **Plan ref:** §3 row P4

### User Stories

| ID | Story | Priority | Module |
|---|---|---|---|
| US-P4-01 | As a user, I want to flip to the front cam for selfies, with my reflection mirrored as expected | S | Flip + mirror |
| US-P4-02 | As a user, I want flash on/off/auto so I can shoot in low light | S | Flash control |
| US-P4-03 | As a user, I want to tap-to-focus and pinch-to-zoom, so I control framing | S | Focus + zoom |
| US-P4-04 | As a user, I want a rule-of-thirds grid I can toggle, so I compose better | S | Grid overlay |
| US-P4-05 | As a user, I want haptic feedback on shutter, so the app feels responsive | S | Haptics |
| US-P4-06 | As a user, I want to jump from a fresh capture into the Editor, so I can fine-tune | S | Editor route |

### Acceptance Criteria

**AC-P4-01: Front cam preview mirrored, saved un-mirrored [Owner: @FE] [Q7 invariant]**
- Given user taps Flip cam on State 3
- When front cam activates
- Then preview shows mirrored feed (`<Camera isMirrored>` on; user's left = screen left, like a mirror)
- And `Haptics.impactAsync(Light)` fires + 180deg flip anim 350ms (UX motion)
- When user captures
- Then saved JPEG is **un-mirrored** (text in scene reads correctly L→R)
- Edge case: flash glyph dims to `COLORS.textMuted` and announces "Flash not available" via VoiceOver (UX State 3 edge case)
- Edge case: capturing during in-flight flip animation — disable shutter until anim resolves (debounce)

**AC-P4-02: Flash off/on/auto cycle [Owner: @FE]**
- Given rear cam active
- When user taps flash glyph repeatedly
- Then state cycles off → on → auto → off
- And glyph swaps with 100ms crossfade (UX motion)
- And subsequent capture honors selected mode (`takePhoto({ flash: 'on' | 'off' | 'auto' })`)
- Edge case: front cam — flash glyph disabled, taps no-op (front cam has no LED on supported devices)

**AC-P4-03: Tap-to-focus reticle anim spec [Owner: @FE]**
- Given user is on State 3 viewfinder
- When user taps inside viewfinder area (NOT in bottom strip control region)
- Then reticle spawns at tap coord, scales 1.4→1.0 + opacity 0→1 over 0–180ms (UX State 5 anim spec)
- And `camera.focus({x, y})` AF lock fires at hold phase (180–580ms)
- And reticle fades 0→opacity over 400ms after hold
- And total reticle lifetime ~800ms
- Edge case: tap during pinch — focus tap suppressed until pinch ends (UX State 5 edge case)
- Edge case: rapid double-tap <50ms apart — debounced to single focus event
- Edge case: AE/AF lock long-press 500ms — v1 polish, may defer to v1.1 (UX State 5 note)

**AC-P4-04: Pinch-to-zoom with badge [Owner: @FE]**
- Given user pinches anywhere in viewfinder
- When pinch active
- Then zoom level updates `<Camera zoom>` prop in real time (clamped to device min/max from `useCameraFormat`)
- And transient `ZoomBadge` shows e.g. "2.0x" in 13pt mono accent, centered top
- And badge fades 800ms after last pinch event (UX State 3 edge case)

**AC-P4-05: Rule-of-thirds grid toggle [Owner: @FE]**
- Given grid glyph in top bar (4th glyph per UX Q F3 resolution)
- When user taps grid glyph
- Then 3x3 overlay renders with 2pt `COLORS.textPrimary` lines @ 30% opacity
- And glyph state persists across screen mounts within single session (no backend persistence in v1 — Settings screen deferred to v1.1)
- Edge case: grid does not render in State 4 (review) or State 2 (denied) — viewfinder-only

**AC-P4-06: Shutter haptics + flash overlay [Owner: @FE]**
- Given State 3 active
- When user taps shutter
- Then `Haptics.impactAsync(Heavy)` fires on press-down
- And shutter button scales 0.92 in 80ms, releases to 1.0 over 120ms spring
- And white flash overlay opacity 0→0.6→0 over 200ms (UX motion table)
- And on save resolution, `Haptics.notificationAsync(Success)` fires + last-photo thumb crossfades 250ms

**AC-P4-07: Editor handoff from State 4 [Owner: @FE]**
- Given user is on State 4 with newly captured photo
- When user taps "Edit"
- Then existing `EditorScreen` mounts with the saved file URI as initial image
- And preset adjustments pre-loaded from capture-time `presetId` (so user starts from baked look as starting point — non-destructive)
- And back gesture from Editor returns to State 3 (NOT State 4)

**AC-P4-08: Last-photo thumb deep-link [Owner: @FE]**
- Given user has captured >=1 photo this session
- When user taps last-photo thumb on State 3
- Then iOS Photos app opens via `Linking.openURL('photos-redirect://')` or asset URI deep link (UX Q F2 resolution)
- And no in-app gallery is rendered (Won't in v1)

**AC-P4-09: Reduce Motion compliance [Owner: @FE]**
- Given `AccessibilityInfo.isReduceMotionEnabled() === true`
- When any motion-table animation triggers (preset snap, shutter press, flip, focus reticle)
- Then scale/spring anims are replaced with opacity-only crossfades (UX motion section)
- And total durations preserved (no instant snaps; just no scale)
- Edge case: reticle still appears, just skips scale phase, fades 200ms

### MoSCoW Matrix (P4)

| Feature | M/S/C/W | Rationale |
|---|---|---|
| Front/rear flip + mirror invariant | S | Plan §2 Should |
| Flash off/on/auto | S | Plan §2 Should |
| Tap-to-focus | S | Plan §2 Should |
| Pinch-to-zoom | S | Plan §2 Should |
| Rule-of-thirds grid | S | Promoted from Could 2026-04-29 |
| Shutter haptics | S | Promoted from Could 2026-04-29 |
| Editor handoff | S | Plan §2 Should |
| Last-photo thumb → Photos deep-link | S | UX Q F2 resolved |
| Exposure compensation slider | C | Plan §2 Could; defer |
| Timer (3s/10s) | C | Plan §2 Could; defer |
| AE/AF lock long-press | C | UX State 5 polish; v1.1 candidate |
| In-app gallery | W | UX Q F2; not in v1 |
| Settings screen | W | Plan scope lock; v1.1 |
| Greyed video stub icon | W | UX/SA both confirmed hide entirely (UX Q12 resolved) |

---

## 5. P5 — QA + Perf Hardening + Ship

**Owner:** @QA + @SEC  **Tag:** `[P5]`  **Effort:** S  **Plan ref:** §3 row P5

### User Stories

| ID | Story | Priority | Module |
|---|---|---|---|
| US-P5-01 | As a user on iPhone 12 mini through 15 Pro, I want consistent perf and behavior, so the app feels reliable | M | Device matrix |
| US-P5-02 | As a privacy-conscious user, I want my permission denials respected and clearly recoverable | M | Permission flow |
| US-P5-03 | As an App Store reviewer, I want privacy disclosures accurate and complete | M | Store metadata |

### Acceptance Criteria

**AC-P5-01: Device matrix pass [Owner: @QA]**
- Given test devices: iPhone 12 mini (iOS 15.1), iPhone 14 (iOS 17.x), iPhone 15 Pro (iOS 18.x)
- When QA runs full UX flow (State 1 → 5) on each
- Then all phase ACs pass on each device
- And fps floor (24) holds on iPhone 12 mini; target (30) holds on iPhone 14 + 15 Pro
- And capture latency <2.5s on iPhone 14 + 15 Pro; <3.5s on iPhone 12 mini

**AC-P5-02: Bug bar at ship [Owner: @QA]**
- Given full QA pass complete
- When defect log reviewed
- Then 0 P0 bugs (crash, data loss, security) open
- And <=3 P1 bugs (broken core flow on >1 device) open
- And all P2/P3 logged with v1.1 milestone

**AC-P5-03: App Store privacy disclosure accurate [Owner: @SEC]**
- Given App Store Connect "Privacy Practices" submission
- When @SEC reviews against actual app behavior
- Then "Camera" disclosed as required, used for app functionality, NOT linked to identity
- And "Photos" disclosed as required (write access via media-library)
- And Location: NOT disclosed (we don't request, `enableLocation: false`)
- And Microphone: NOT disclosed (no mic permission requested in v1)

**AC-P5-04: No PII / preview frames leave device [Owner: @SEC] [Open Q9 closure]**
- Given any preview frame, captured photo, or filter computation
- When network traffic monitored via Charles/Proxyman over a 30 min session
- Then ZERO outbound HTTP requests carry image bytes, frame data, or EXIF
- And no analytics SDK logs frame-level metadata
- Edge case: crash reporter (if any) must scrub image paths before upload

**AC-P5-05: Bundle size budget [Owner: @PERF]**
- Given release IPA built and inspected
- When IPA size compared to last pre-vision-camera release
- Then delta <=15 MB target / <=25 MB floor (SA §6.4)
- And `assets/preset-sample.jpg` (~30 KB) + total camera assets <2 MB (plan R5)

---

## 6. UX State-by-State Acceptance (Pass = What?)

### State 1 — First Launch / Permission Pending [Owner: @FE + @UX]

**AC-S1-01: Branded splash visible behind iOS alert**
- Given fresh install, first launch
- When app mounts and triggers `requestCameraPermission()`
- Then bg = `COLORS.background` (#0A0A0A), 64pt logo @ 38% from top tinted `COLORS.accent`
- And "Ready when you are" 17pt textPrimary + "Tap allow to start shooting" 13pt textSecondary visible
- And NO interactive controls behind alert (no tap-through possible)

**AC-S1-02: Background-during-alert recovery**
- Given user backgrounds app while iOS permission alert is on screen
- When user foregrounds back
- Then app re-evaluates `useCameraPermission().hasPermission`
- And routes to State 3 (granted) OR State 2 (denied), NOT a stuck State 1
- Edge case: if permission state still `notDetermined`, re-trigger request once; if user backgrounds twice, route to State 2 with "Use a photo instead" path

### State 2 — Permission Denied [Owner: @FE + @UX]

**AC-S2-01: Empty state copy and layout**
- Given camera permission status `denied`
- When State 2 mounts
- Then 56pt CameraOff icon (Lucide) `COLORS.textSecondary` centered
- And "Camera access is off" 20pt semibold textPrimary
- And explainer body 14pt textSecondary, max-width 280pt, line-height 1.4
- And "Open Settings" primary CTA (48pt tall, accent bg, #0A0A0A 16pt semibold text)
- And "Use a photo instead" secondary text-only action 14pt textSecondary
- And ✕ close button top-left, 44x44pt hit area

**AC-S2-02: Settings deep-link round-trip restores camera within `TIMING.normal`**
- Given user is on State 2
- When user taps "Open Settings" → `Linking.openURL('app-settings:')` → grants permission in iOS Settings → returns to BinoCamera (foreground event)
- Then app re-checks `hasPermission` on resume
- And State 2 → State 3 fade transition completes within `TIMING.normal` (250ms) of foreground event
- And camera mounts and live preview visible <=500ms total round-trip after foreground
- Edge case: user grants then immediately revokes — State 3 still mounts briefly, then if frame processor errors, fall back to State 2

**AC-S2-03: "Use a photo instead" graceful fallback**
- Given user denies camera permission and taps "Use a photo instead"
- When fallback fires
- Then app routes to existing HomeScreen / image picker (per plan R4)
- And user can complete edit flow without ever granting camera

### State 3 — Live Preview [Owner: @FE + @UX]

**AC-S3-01: Top bar layout and contrast**
- Given State 3 mounted
- When viewfinder renders
- Then top bar 56pt anchored to safe-area-top with scrim gradient `rgba(10,10,10,0.7) → transparent` over 88pt
- And ✕ left, preset name pill center, ⚡ + ⟳ right (gap 16pt)
- And contrast against scrim midpoint >=14:1 (WCAG AAA Normal)
- Edge case: bright outdoor scene without scrim would drop <3:1 — scrim is non-negotiable; if user has Increase Contrast enabled, add 0.5pt `COLORS.border` glyph outline

**AC-S3-02: Preset strip behavior**
- Given 7 presets loaded (Original + Portra 400 + Kodak Gold + Fuji Superia + Ilford HP5 + Vintage 70s + CineStill 800T)
- When user swipes horizontally
- Then strip snaps to center (snapToInterval = thumbWidth + gap), 64pt thumbs, 8pt gap (`SPACING.sm`)
- And selected cell has 2pt accent ring + scale 1.08
- And label appears ONLY under selected cell (11pt accent)
- And `Haptics.selectionAsync()` fires on snap to new preset

**AC-S3-03: Shutter row layout**
- Given State 3 mounted
- When shutter row rendered
- Then shutter button 76pt circle, white inner 68pt + 4pt bg gap + outer ring textPrimary
- And left slot last-photo thumb 56pt OR placeholder if empty
- And right slot 56pt invisible spacer (NOT a greyed video icon — UX Q12 resolved)
- And bottom anchor: `SPACING.lg` (24pt) + safe-area-bottom

**AC-S3-04: Orientation lock**
- Given device rotates from portrait to landscape
- When orientation event fires
- Then app stays portrait-locked (per `app.json`)
- And only top-bar glyphs counter-rotate 90/180/-90 over `TIMING.normal`
- And strip + shutter stay in place (no layout reflow)

### State 4 — Post-Capture Review [Owner: @FE + @UX]

**AC-S4-01: Auto-save BEFORE modal mount**
- Given user taps shutter on State 3
- When State 4 mounts
- Then file already saved to Photos (no extra "Save" button visible)
- And status line shows `Saved to Photos · {presetName}` 12pt textSecondary with success ✓ icon
- Edge case: save failed — status line replaced with `⚠ Couldn't save — tap to retry` in `COLORS.error`

**AC-S4-02: Three actions Retake / Edit / Done**
- Given State 4 mounted
- When action row rendered
- Then 3 equal 48pt buttons w/ gap `SPACING.sm`
- And Retake (secondary, surface bg + border, textPrimary) → discards screen, pops back to State 3 (file stays in Photos)
- And Edit (primary, accent bg, #0A0A0A text) → routes to EditorScreen with file URI
- And Done (ghost, textSecondary text-only) → returns to State 3 with last-photo thumb updated

**AC-S4-03: Default action = Done; swipe-down-to-dismiss [Q8 resolution]**
- Given State 4 presented as `presentationStyle: 'fullScreen'` modal
- When user swipes down (iOS gesture) OR hardware back
- Then same as Done — return to State 3, no discard
- And user is back to viewfinder in <500ms total

**AC-S4-04: Slow-capture skeleton**
- Given capture exceeds 2.5s success target
- When State 4 mounts before JPEG fully written
- Then photo frame shows shimmer skeleton (`COLORS.shimmer`) until file ready
- And visual state never appears "stuck" — shimmer = active feedback

### State 5 — Tap-to-Focus [Owner: @FE + @UX]

**AC-S5-01: Reticle worklet anim**
- See AC-P4-03 (full anim spec covered there)

**AC-S5-02: Control region exclusion**
- Given user taps in bottom strip area (preset strip / shutter / thumbs zone)
- When tap event fires
- Then NO focus reticle spawns
- And tap is routed to the appropriate control (preset cell, shutter, thumb)
- Impl: `Gesture.Tap()` scoped to viewfinder area only via gesture-handler

**AC-S5-03: Pinch interaction priority**
- Given user is mid-pinch
- When tap event arrives
- Then tap suppressed (no focus reticle) until pinch ends
- And pinch updates zoom in real time

---

## 7. Permission Matrix Acceptance

| Scenario | AC ID | Owner | Given/When/Then |
|---|---|---|---|
| Camera granted | AC-PERM-01 | @FE | Given fresh install + grant on iOS alert → When app launches → Then routes Home → Camera → State 3 with live preview <1.5s |
| Camera denied | AC-PERM-02 | @FE + @UX | Given user taps "Don't Allow" → When State mounts → Then State 2 visible w/ "Open Settings" + "Use a photo instead" CTAs |
| iOS 17+ Limited Photo Library | AC-PERM-03 | @SEC + @FE | Given user grants Camera + selects "Limited" for Photos → When user captures → Then save still succeeds via `MediaLibrary.saveToLibraryAsync` (write-only does NOT need full library access on iOS 17+) — copy in State 2 stays unchanged because Limited applies to Photos read, not Camera (UX State 2 edge case) |
| Mid-session camera revoke | AC-PERM-04 | @FE | Given user is on State 3 and revokes Camera in Settings → When user returns to app → Then preview blacks out and routes to State 2 within 1s of foreground event; no crash |
| Mid-session Photos revoke | AC-PERM-05 | @FE | Given user is on State 3 → revokes Photos → captures → When save fails → Then State 4 shows `⚠ Couldn't save — tap to retry` (AC-P3-05, AC-S4-01) |
| Permission `notDetermined` after relaunch | AC-PERM-06 | @FE | Given iOS resets permission state (rare) → When app launches → Then State 1 splash + alert re-triggered (no stuck blank screen) |

---

## 8. Front Cam Acceptance (Q7 Invariant)

| AC ID | Owner | Statement |
|---|---|---|
| AC-FRONT-01 | @FE | Preview MIRRORED on front cam (`<Camera isMirrored>` true) — user's left = screen left (mirror behavior, matches iOS Camera + Snapchat + Instagram) |
| AC-FRONT-02 | @FE | Saved photo UN-MIRRORED — text in scene reads correctly L→R in saved JPEG (vision-camera `takePhoto()` default, confirm in FE spike per SA §6) |
| AC-FRONT-03 | @FE | Flash glyph dimmed to `COLORS.textMuted` when front cam active (no LED on supported iPhones) |
| AC-FRONT-04 | @FE | Flip animation: 180deg rotate over 350ms `Easing.inOut(Easing.cubic)`, viewfinder masked black at 50% mark to hide format swap (UX motion table) |
| AC-FRONT-05 | @FE | `Haptics.impactAsync(Light)` fires on flip tap |
| AC-FRONT-06 | @FE | Shutter disabled during flip animation (debounce until animation resolves) |

---

## 9. Negative Acceptance Criteria (Refused in v1)

These must be **absent** at ship. Any presence = bug.

| Refused Feature | AC ID | Owner | Verification |
|---|---|---|---|
| Video recording | AC-NEG-01 | @QA | No `recordAsync` / `startRecording` UI entry point; no record button rendered (right slot in shutter row = invisible spacer per UX State 3) |
| RAW capture | AC-NEG-02 | @QA | `takePhoto({ photoCodec })` does NOT expose RAW; only JPEG path |
| Manual ISO / shutter speed | AC-NEG-03 | @QA | No manual exposure UI; no ISO slider, no shutter-speed picker |
| In-app gallery | AC-NEG-04 | @QA + @UX | Last-photo thumb tap goes to iOS Photos via deep link (AC-P4-08); no in-app gallery screen exists |
| Settings screen | AC-NEG-05 | @QA + @UX | No Settings route in nav; no review-on/off toggle, no GPS/HEIC/JPEG toggles in v1 (UX Q F1 resolution) |
| Greyed video stub icon | AC-NEG-06 | @QA + @UX | Right slot in State 3 shutter row = invisible spacer, NOT a dimmed video glyph (UX Q12 + SA §7 both confirmed hide entirely) |
| Microphone permission request | AC-NEG-07 | @SEC | `app.json` does NOT contain `NSMicrophoneUsageDescription`; vision-camera plugin `enableMicrophonePermission: false` |
| Network requests w/ image data | AC-NEG-08 | @SEC | Network traffic audit shows zero image bytes leaving device (AC-P5-04) |
| Burst mode | AC-NEG-09 | @QA | Long-press shutter does NOT trigger burst capture; only single tap → single capture |
| Cloud sync | AC-NEG-10 | @SEC + @FE | No iCloud sync, no third-party cloud SDK linked in IPA |

---

## 10. Owner Tag Index (1:1 QA Test Plan Mapping)

| Owner | AC IDs |
|---|---|
| @FE | P1-01, P1-02, P1-04, P1-05, P2-01, P2-02, P2-03, P2-04, P3-01, P3-02, P3-03, P3-04, P3-05, P4-01, P4-02, P4-03, P4-04, P4-05, P4-06, P4-07, P4-08, P4-09, S1-01, S1-02, S2-01, S2-02, S2-03, S3-01, S3-02, S3-03, S3-04, S4-01, S4-02, S4-03, S4-04, S5-01, S5-02, S5-03, PERM-01, PERM-02, PERM-04, PERM-06, FRONT-01..06 |
| @PERF | P2-01, P2-05, P5-05 |
| @QA | P3-01, P5-01, P5-02, NEG-01..06, NEG-09 |
| @SEC | P1-03, P3-03, P5-03, P5-04, PERM-03, PERM-05, NEG-07, NEG-08, NEG-10 |
| @UX | S1-01, S2-01, S3-01, S3-02, S3-03, S4-01..04, S5-01, NEG-04, NEG-05, NEG-06 |

---

## 11. Open Questions / Unresolved

1. **HEIC vs JPEG default for v1** — RA recommendation: lock to JPEG for v1 simplicity (AC-P3-03). @FE to confirm during P3. Assumption: JPEG.
2. **EXIF GPS strip default** — @SEC to sign off (AC-P3-03 says strip; SA §5 already says `enableLocation: false`). Assumption: stripped.
3. **AE/AF lock long-press** — UX flagged as v1 polish vs v1.1 (UX State 5 note). @PM to call. Assumption: defer to v1.1.
4. **Preset sample image source** — UX Q3 / plan §7 Q11 — needs CC0 source w/ skin + greens + sky + neutral. RA assumption: @FE picks during P4; if blocking, escalate to @PM.
5. **`react-native-worklets` peer-dep version** — SA §6.3 flagged 0.8.1 may need bump to 0.9+. @FE to verify in spike.
6. **delta-E measurement methodology** — RA assumption: CIE Delta E 2000 (CIEDE2000) on 24-patch ROI from Macbeth chart under fixed 5500K daylight, measured in `Lab` space. @QA spike to confirm tooling.
7. **Capture latency p50 vs p95 split** — plan §6 says "<2.5s" but doesn't specify percentile. RA defaulted to p50<=2.5s, p95<=3.5s on iPhone 12 mini. @PERF to confirm budgets.
8. **Crash reporter scrubs image paths** — AC-P5-04 edge case, depends on whether any crash reporter SDK is present. @SEC to audit; if none present, AC trivially passes.
9. **`presetId` storage on captured photo** — AC-P3-04 says sidecar JSON or PhotoKit attribute. @FE to pick mechanism during P3 (PhotoKit `localIdentifier` keyed map in AsyncStorage is likely simplest).
10. **iPhone 12 mini availability for QA** — device matrix names it as floor target; if unavailable, fall back to iPhone SE (2nd gen) or iPhone 11. @QA to confirm device pool.
