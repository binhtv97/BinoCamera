# Plan — Live Camera Capture with Film Filter

**Created:** 2026-04-29
**Last updated:** 2026-04-30 (PM synthesis after 5-agent parallel dispatch)
**PM:** SOC Edu OS PM (acting)
**Status:** All 5 parallel dispatches delivered (RA / FE / QA / SEC / PERF). New gates open before P1 coding can start: (1) ~90 min on-device spike run on iPhone 12 mini to fill fps/dE/latency tables, (2) `react-native-worklets` peer-dep audit, (3) `ios/` regen via `expo prebuild --clean`, (4) source CC0 sample image. Before P3 starts: 3 SEC P0 actions (writeOnly, app.json + plugin string sync, EXIF copy across Skia re-encode).

**Scope locked (2026-04-29):** iOS only v1 · stills only v1, video deferred to v2 · no monetization (personal project) · no Settings screen in v1 (deferred to v1.1) · captures save to system Photos library (last-photo thumb deep-links to iOS Photos app, no in-app gallery) · rule-of-thirds grid overlay included in v1

---

## 1. Epic Summary

Extend BinoCamera from a gallery-only color grader into a true film camera. Users open the app, see a live viewfinder with the currently selected film preset (Portra 400, Kodak Gold, Ilford HP5, etc.) applied in real time, swipe through presets like a film roll, hit the shutter, and the captured full-resolution photo is saved with the same look "baked in." The current Skia color-matrix pipeline is reused so the preview and final image stay visually consistent. Goal: ship a camera screen that feels native, runs at 30 fps on mid-tier devices, and slots cleanly into existing nav (Home → Camera → Editor).

## 2. MoSCoW (v1)

**Must**
- Live camera preview (rear cam) with permissions flow
- Real-time Skia film filter overlay on preview at >=24 fps
- Capture full-resolution photo with selected preset baked in
- Save to device library via existing `useExport` / `expo-media-library`
- Preset strip (horizontal, swipeable) on camera screen
- iOS only (min iOS 15.1); Android deferred to a later milestone

**Should**
- Front/rear camera flip
- Flash on/off/auto
- Tap-to-focus, pinch-to-zoom
- "Open in Editor" path post-capture for fine adjustment
- Rule-of-thirds grid overlay toggle (promoted from Could, 2026-04-29)
- Haptics on shutter (promoted from Could, 2026-04-29)

**Could**
- Exposure compensation slider
- Timer (3s / 10s)

**Won't (v1)**
- Video recording with filter
- RAW capture
- Manual ISO/shutter controls
- Burst mode
- Cloud sync

## 3. Phased Milestones

| Phase | Scope | Effort | Owner |
|-------|-------|--------|-------|
| P1 — Camera lib decision + integration | ✅ **CODE DONE 2026-04-30** — `src/screens/camera-screen.tsx` (163L, state machine + blank `<Camera>` State 3), `src/components/camera/permission-pre-prompt.tsx` (138L, State 1), `src/components/camera/permission-denied-view.tsx` (177L, State 2), `src/components/ui/skia-icon.tsx` (57L) + `src/constants/icon-paths.ts` (Close glyph only — flash/flip/grid/shutter/lock deferred to P4). Nav wired (`HomeScreen` primary "Capture" CTA → CameraScreen, secondary "Select Photo" preserved). AppState mid-session revoke listener wired per @SEC §7. v5 API drift handled (`VisionCamera.cameraPermissionStatus` getter replaces v4 `Camera.getCameraPermissionStatus()`). **Pending human device run** to validate live feed (sim shows fallback text — no real camera in simulator). Pre-gate B4 ✅, S1 ✅, S2 ✅ already closed; S3 deferred to P3. | M | @FE |
| P2 — Real-time filter pipeline | ✅ **CODE DONE 2026-04-30** — `src/hooks/use-camera-filter.ts` (178L, owns `SharedValue<readonly number[]>` ColorMatrix + worklet via `Skia.ColorFilter.MakeMatrix`), `src/hooks/use-camera-filter-marks.ts` (37L, JS-thread mark sinks via `runOnJS`), `src/components/camera/camera-viewfinder.tsx` (180L, `<SkiaCamera>` mount + close + P2-debug preset-cycle FAB). `perf-marks.ts` extended (139L) with `FRAME_PROC_START/END`, `PRESET_MUTATE_START/APPLIED`. R3 invariant enforced via doc comment (must consume `buildColorMatrix(preset.adjustments)`; capture P3 reuses same SharedValue). **API drift handled:** v5 dropped `useCameraFormat` (use `constraints` array), bare `<Camera>` lost `frameProcessor` prop (use `<SkiaCamera onFrame>` from `react-native-vision-camera-skia`). **Pending human device run** for fps benchmark via Xcode Instruments (Spike A B1 still PENDING). | L | @FE + @PERF |
| P3 — Capture + bake filter into full-res | ✅ **CODE DONE 2026-04-30** — `src/hooks/use-camera-capture.ts` (191L) owns the 6-step pipeline (`takePhoto` HEIC → Skia.Image decode → offscreen Surface → ColorMatrix paint → encode JPEG q92 → File.write cache → EXIF wash → `saveToLibraryAsync`). `src/services/exif-policy.ts` (88L) — `applyExifPolicy()` shim. `src/components/camera/p3-shutter-button.tsx` (65L) + `p3-capture-toast.tsx` (56L) — debug UX, marked for P4 replacement. `perf-marks.ts` extended with 6 P3 marks. R3 invariant: matrix snapshotted at `CAPTURE_START` so mid-capture preset cycle doesn't alter in-flight grade. Single-flight via useRef. ⚠ **SEC-FU-1 GAP DISCOVERED:** `expo-image-manipulator` has NO EXIF copy API — graded JPEG ships with NO datetime/camera/lens EXIF in v1.0. GPS strip enforced upstream by vision-camera v5 default (location is opt-in via separate Nitro module, never invoked). Needs follow-up: `piexif-rn`-style lib OR Nitro EXIF module before full @SEC sign-off. **Pending human device run** for L3 latency (instrumentation in place via `[perf-marks] capture[<presetId>]` log line). | M | @FE |
| P4 — UX polish | ✅ **CODE DONE 2026-04-30** — 12 new files in `src/components/camera/` + 2 hooks. Tier-1 Must items all DONE: preset strip (`preset-strip.tsx` 156L + `preset-cell.tsx` 152L, FlatList + snapToInterval + runtime ColorMatrix on shared sample), polished shutter (`shutter-button.tsx` 128L + `expo-haptics` Medium impact), post-capture modal (`post-capture-modal.tsx` 200L, slide-up + 4s auto-dismiss + Done/Edit), Editor handoff (`navigation.navigate('Editor', {imageUri})` + `clearLastCapture()`), front/rear flip (`use-camera-controls.ts` 123L), flash off/auto/on cycle, top bar (`top-bar.tsx` 152L), last-photo thumb (`last-photo-thumb.tsx` 102L → `Linking.openURL('photos-redirect://')`), grid overlay (`grid-overlay.tsx` 54L). Tier-2 Should: tap-to-focus DONE (reticle UI + native `cameraRef.current?.focusTo({x,y})` wired), AE/AF lock UI DONE (long-press 500ms → pill; native lock calls deferred to v1.1 — needs controller ref on `onStarted`). Pinch-to-zoom DEFERRED to v1.1 (SkiaCamera doesn't expose `zoom` prop; needs imperative `CameraController.setZoom` route — @SA architectural call). `GestureHandlerRootView` wrapper added in `App.tsx`. P3 debug files deleted (`p3-shutter-button.tsx`, `p3-capture-toast.tsx`). TypeScript clean. | M | @UX → @FE |
| P5 — QA + perf hardening + ship | Device matrix testing (per `reports/qa-test-plan.md` §1), perf budget enforcement (per `reports/perf-budgets.md` D1-D6), permission edge cases, store metadata review | S | @QA + @SEC |

Effort legend: S = <=2 days, M = 3-5 days, L = 1-2 weeks.

## 4. Risk Register (Top 5) — Refreshed 2026-04-30

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|------------|--------|------------|
| R1 | Frame processor incompat with RN 0.81 + new arch | Low | High | ✅ De-risked by SA. @FE Spike A drafted (`fe-spike-results.md` §1) but PENDING ON-DEVICE RUN — fps numbers must land before P2 sign-off. @FE projects pass (5% GPU at 1080p). Worklets peer 0.8.1 vs 0.9 still open (B2). |
| R2 | ~~Android low-end perf~~ | n/a | n/a | Out of scope for v1 (iOS only) |
| R3 | Preview look != captured photo look (color space, resolution, sensor curves) | Med | High | @FE Spike B drafted with delta-E 2000 protocol on Macbeth chart, 25 sample pairs (`fe-spike-results.md` §2). @QA visual regression suite TC-VR-01..10 maps R3 1:1 (`qa-test-plan.md` §4). PENDING ON-DEVICE RUN. Mitigation if fail: lock WB on capture (SA §4). |
| R4 | Camera + photo library permissions denial / iOS 17+ limited library mode | Med | Med | ✅ @SEC verdict COMPLIANT (`sec-permission-review.md`). 3 P0 actions tracked in §8 pre-P3 gates: writeOnly flag (`useExport.ts:19`), app.json + plugin string sync, EXIF copy across Skia re-encode. Permission matrix TC-PERM-01..11 maps all denial paths. |
| R5 | Grain/dust overlay PNG asset weight balloons bundle size | Low | Med | ✅ @PERF locked: assets <=2 MB, preset sample <=400 KB, NO new PNG under `assets/grain*` or `assets/dust*` (CI gate G5). Procedural Skia shaders only. Sample image source still open (Q11). |

## 5. Cross-Agent Handoffs (Status)

- **@SA:** ✅ Done — `reports/sa-camera-library-decision.md` (vision-camera 5.0.8, min iOS 15.1).
- **@UX:** ✅ Done — `reports/ux-camera-wireframes.md` (5 states + a11y + motion). **Revision pending:** drop `@shopify/flash-list` (use FlatList), drop `lucide-react-native` (Skia/SVG fallback) per @FE §7. State 4 hint copy after 2 retries (SEC-FU-4).
- **@RA:** ✅ Done — `reports/ra-acceptance-criteria.md`. 5 phases × ACs + permission matrix + negative ACs + owner index. 10 RA assumptions flagged at end (mostly delegated to @FE/@QA in spike).
- **@FE:** ✅ Done (spike DESIGN) — `reports/fe-spike-results.md`. 3 spikes drafted (A: fps, B: dE, C: latency) + HEIC/JPEG recommendation (HEIC intermediate, JPEG q92 graded out) + front-cam mirror verification. **PENDING ON-DEVICE RUN ~90 min** to fill numeric tables (B1).
- **@QA:** ✅ Done — `reports/qa-test-plan.md`. Device matrix 9 cells, 5-state TCs, permission matrix, R3 visual regression w/ Macbeth + delta-E 2000, P0/P1/P2 ship gate. 9 numeric thresholds (TBDs in §11) reconciled with @RA below.
- **@SEC:** ✅ Done — `reports/sec-permission-review.md`. Verdict COMPLIANT. EXIF policy: preserve datetime+camera info+exposure, strip GPS at origin, set Software=`BinoCamera 1.0`. App Store privacy = "Data Not Collected" all categories. 6 follow-ups (SEC-FU-1..6); 3 are P0 blockers for P3 (see §8).
- **@PERF:** ✅ Done — `reports/perf-budgets.md`. Latency L1-L12, memory <=380 MB peak / 450 MB ceiling, IPA cap 60 MB, asset budget 2 MB, battery <=3%/5min, CI gates G1-G6 + W1-W3 + D1-D6 (manual device tier), instrumentation plan with `src/services/perf-marks.ts`.

## 6. Success Criteria (v1 Done)

- Preview holds >=30 fps on iPhone 12 mini with active filter (24 fps floor on older devices) — PERF L1
- Capture-to-saved p50 <=2.0s / p95 <=2.5s on iPhone 12 mini for 12 MP photo — PERF L3 (RA Q7 resolved)
- Filter applied in capture is visually within delta-E 2000 mean <=2.5 / max <=5.0 of preview (Macbeth, fixed lighting) — QA TC-VR-01..04
- 0 P0 bugs, <=3 P1 bugs in QA matrix
- All permissions handled gracefully (granted / denied / limited library)
- IPA total <=60 MB; assets <=2 MB; no new PNGs under `assets/grain*|dust*`
- Battery drain <=3% per 5-min viewfinder session at 50% brightness
- Memory peak <=380 MB target / 450 MB ceiling on iPhone 12 mini

## 7. Open Questions

**Resolved (2026-04-29):**
1. ~~Target platforms v1~~ → **iOS only**
2. ~~Min OS versions~~ → **iOS 15.1**
3. ~~Video later?~~ → **Yes, v2 roadmap**
4. ~~Monetization~~ → **None**
7. ~~Front cam mirroring~~ → **preview mirrored, saved un-mirrored** (UX). @FE §5 confirmed v5 default behavior; verification step folded into Spike A.
8. ~~Editor entry post-capture~~ → **stay on camera with modal review** (UX)

**Resolved (2026-04-30):**
5. ~~Capture format JPEG vs HEIC~~ → **HEIC intermediate from `takePhoto()`, JPEG q92 graded output to Photos library** (per @FE §4). Net cache footprint -1.5 MB peak. Future v1.1 user toggle deferred.
6. ~~EXIF GPS strip~~ → **strip GPS at origin via `enableLocation: false` (defense-in-depth, no post-process scrub needed)**; preserve datetime+camera+lens+exposure; set Software tag to `BinoCamera 1.0` (@SEC §3.1). **Caveat:** Skia `encodeToBytes` strips ALL EXIF — @SEC SEC-FU-1 mandates `expo-image-manipulator` copy from source onto graded JPEG before save. Tracked as P3 pre-gate in §8.
9. ~~Offline-only commitment~~ → **APPROVED** (@SEC §4). Zero outbound traffic, all on-device. Written guarantee in §4.3 of SEC report. CI grep guard added as W-gate (SEC-FU-2).
10. ~~Bundle / IPA cap~~ → **60 MB IPA cap, 18 MB camera native delta ceiling** (@PERF §3). Pre-vision-camera baseline still TBD — @FE measures during spike.

**Resolved (2026-04-30, PM decisions batch):**
11. ~~Preset sample image source~~ → **PM owns. Criteria: Unsplash CC0 portrait with skin+greens+sky+neutral, downsampled to 1024×1024, JPEG q0.85, <=400 KB. Target: `assets/preset-sample.jpg`.** Candidate search: Unsplash "outdoor portrait nature" filter CC0. Action: PM picks one URL, downloads, downsamples via `imagemagick`, commits. Window: before B1 device run (so @FE can use the actual asset for visual checks). Hard fail >800 KB.
15. ~~PERF Q8 CI archive capability~~ → **No `.github/workflows/` exists in repo.** Decision: @BUILD dispatch deferred to pre-P5 (one cohesive setup pass for CI + EAS + release config). Until @BUILD ships CI, gates **G1 (IPA size), G4 (Hermes bundle), H1 (offline grep), H5 (npm audit)** degrade to **manual pre-release checks** owned by PM. Tracked under §8.3 H-gates with manual fallback note.

12. ~~Tap-to-record stub in v1 UI~~ → invisible spacer (resolved 2026-04-29)

**Discovered post-dispatch (low priority, not blocking v1):**
13. ~~RA Q3 — AE/AF lock long-press~~ → **IN-SCOPE v1** per UX rev 2026-04-30 (State 5b: 500ms long-press, 2x reticle pulse, "AE/AF Locked" pill, tap-to-release). Owner: @FE during P4. RA's prior "defer to v1.1" overruled.
14. RA Q9 — `presetId` storage on captured photo → AsyncStorage keyed by PhotoKit `localIdentifier` (RA assumption, @FE owns during P3)

---

## 8. Pre-Implementation Gates (NEW 2026-04-30)

### 8.1 Pre-P1 Gates (must close before any P1 install/code happens)

| ID | Gate | Owner | Effort | Blocking |
|----|------|-------|--------|----------|
| B1 | Run all 3 @FE spikes on iPhone 12 mini (Spike A via **Xcode Instruments → Time Profiler / GPU**, NOT in-app HUD — see §9 enableFpsGraph note); fill numeric tables: §1.6 fps, §2.7 dE, §3.6 latency, §4.5 HEIC sizes, §5.5 mirror verify | @RN/@FE (human w/ device) | ~90 min on device | P1 sign-off |
| B2 | ~~`react-native-worklets` peer-dep audit~~ → ✅ **GREEN-static (2026-04-30, @FE rev2)**. All vision-camera v5 peers declared as `"*"` wildcards; `react-native-worklets@0.8.1` matches lockfiles. No `package.json` edit needed. Runtime audit (`expo install --check`) folded into B1 human-shot. | @FE | done | — |
| B3 | `ios/` folder regen — `/ios` is `.gitignore`d so no hand-edits to preserve. Run `npx expo prebuild --platform ios --clean && cd ios && pod install`. Sandbox blocked agent; human one-shot during B1 session. | human (during B1) | <15 min | P1 build |
| B4 | ~~Source CC0 preset sample image~~ → ✅ **DONE 2026-04-30**. `assets/preset-sample.jpg` committed (149 KB, 1024×1024, JPEG q85, EXIF stripped). Source: Unsplash photo-1709287253135-865c92751871 ("woman on lush green hillside" — skin+greens+sky+neutral). License: Unsplash (free for commercial, no attribution required). | PM | done | — |

### 8.2 Pre-P3 Gates (must close before capture pipeline coding starts)

| ID | Gate | Owner | Source |
|----|------|-------|--------|
| S1 | ~~Pass `writeOnly: true` to `MediaLibrary.requestPermissionsAsync`~~ → ✅ **APPLIED 2026-04-30** at `src/hooks/useExport.ts:19` (`MediaLibrary.requestPermissionsAsync(true)`). Single hook serves both Editor and Camera — single permission posture; v0 users get one-time re-prompt. | PM | done |
| S2 | Update `app.json`: rewrite `NSPhotoLibraryAddUsageDescription` (capture-focused copy), `NSPhotoLibraryUsageDescription` (read-only copy), AND sync `NSCameraUsageDescription` literal with vision-camera plugin `cameraPermissionText` (single source of truth: `"BinoCamera needs camera access to capture photos with film filters."`). Re-run `expo prebuild --platform ios --clean` after edit. | @FE + @BUILD | SEC §2.1-§2.3 |
| S3 | ✅ **DONE 2026-04-30** — Closed via `piexifjs@1.0.6` (pure-JS) + JPEG-direct capture (`usePhotoOutput({ containerFormat: 'jpeg' })`). New `src/services/exif-pipeline.ts` (130L) wraps piexif extract/policy/inject. `exif-policy.ts` rewrote (70L) calling into pipeline; signature unchanged. `use-camera-capture.ts` (199L) round-trips EXIF: extract from raw → strip GPS + drop UserComment/MakerNote + overwrite Software=BinoCamera 1.0 → inject into Skia-graded JPEG → save to library. Graceful try/catch fallback: if piexif fails, save graded-no-EXIF (never lose user's photo). Memory peak 12-15 MB during round-trip (sequential, well under 380 MB capture-spike budget). | @FE | SEC §3.4 / SEC-FU-1 |

### 8.3 Pre-Ship Gates (P5 hardening)

| ID | Gate | Owner | Source |
|----|------|-------|--------|
| H1 | CI grep guard: fail build on any new `fetch\(|axios|XMLHttpRequest|Sentry|Analytics|Amplitude|Mixpanel|Firebase|Crashlytics` hit in `src/`. **Until @BUILD lands CI, runs as PM manual pre-release `grep -rE` check.** | @BUILD (manual fallback: PM) | SEC-FU-2 |
| H2 | Mid-session permission revoke `AppState` listener routing Camera revoke → State 2 on foreground | @FE | SEC §7 |
| H3 | App-backgrounding splash blur to hide preview/photo from iOS task-switcher snapshot | @FE | SEC-FU-5 |
| H4 | Device-tier gates D1-D6 (PERF §6.3) on iPhone 12 mini Instruments runs | @QA | PERF §6 |
| H5 | `npm audit --omit=dev --json` block release on HIGH/CRITICAL; Dependabot/Renovate monthly. **Until @BUILD lands CI, PM runs `yarn npm audit` manually pre-release.** | @BUILD (manual fallback: PM) | SEC-FU-6 |

---

## 9. Reconciliation Notes (PM 2026-04-30)

**Numeric threshold alignment (RA × PERF × QA):**

| Metric | RA | PERF | QA TBD ref | Status |
|---|---|---|---|---|
| Capture latency p50 | <=2.5s (p50<=2.5/p95<=3.5 inferred) | **L3 target <=2.0s, ceiling 2.5s, fail >3.5s** | TC-PERF-03 | ✅ Use PERF (tighter target with same plan ceiling) |
| Cold start | <=1.5s target / 2.5s floor | **L7 target <=2.0s / 2.5s / 3.5s** | TC-PERF-06 | ⚠ RA tighter than PERF target — use PERF (PERF accounts for Nitro cold-start measured) |
| Preset switch | <=16ms shared-value mutation, next frame <=33ms | **L6 <=33ms / 66ms / 100ms** | TC-PERF-07 | ✅ Aligned (RA's 16ms is internal SharedValue write, PERF's 33ms is end-to-end visible) |
| Memory peak | <300 MB (RA AC-P2-05) | **<=380 MB target, 450 MB ceiling for capture spike** | TC-PERF-04/05 | ⚠ RA's 300 MB is preview-only (correct); PERF 380/450 is capture spike (correct). Both stand for different states. QA refresh: TC-PERF-04 → 50 MB growth over 50 captures stays; TC-PERF-05 → 450 MB ceiling. |
| delta-E threshold | mean<=5 / max<=8 (RA AC-P3-01) | n/a | TC-VR mean<=2.5/max<=5.0 | ⚠ QA TIGHTER than RA (mean<=2.5 vs <=5). Use QA — Macbeth chart with controlled lighting affords stricter target; RA threshold is for less-controlled scenes. |
| Battery 5-min | not specified | **<=3% / 5 min / 50% bright** | TC-PERF-09 was 15%/10min | ✅ Use PERF (3%/5min ≈ 6%/10min — tighter than QA's 15%/10min, replace) |
| Bundle IPA cap | <=15 MB delta target / <=25 MB | **<=60 MB total IPA, <=18 MB camera native delta** | TC-PERF-10 | ✅ Aligned (RA delta = PERF native delta). Use PERF for total IPA. |
| fps floor | >=30 target / >=24 floor | **L1 30 target, 28 warn, 24 hard fail; L2 p1 frame** | TC-PERF-01 | ✅ Aligned. Use PERF for granularity. |

**New finding 2026-04-30 (post-build):**

- **vision-camera v5.0.8 has NO Expo Config Plugin** (v4 had one; v5 dropped it for Nitro autolinking). The original `app.json` plugins block referencing `react-native-vision-camera` caused `expo prebuild` to fail with `ERR_MODULE_NOT_FOUND`. **Resolved**: removed the plugins block entry; `Info.plist` permission strings via `ios.infoPlist` directly are sufficient, and Nitro autolinking handles native pod integration automatically (verified: 21 vision-camera/Skia/Nitro pods in `ios/Podfile.lock`). **@SEC Q6 GPS-strip preserved by default**: v5 location is opt-in via a separate Nitro module call (Location.nitro); we never invoke it, so GPS will not be embedded in EXIF. Microphone similarly opt-in (no `NSMicrophoneUsageDescription` in `Info.plist` → never requested). Plugin's `cameraPermissionText` synced into `infoPlist.NSCameraUsageDescription` directly.
- **expo-file-system v19 API change:** `FileSystem.cacheDirectory` and `FileSystem.copyAsync` removed at top level. Migrated `useExport.ts` to new class-based API: `import { File, Paths } from 'expo-file-system'` → `new File(uri).copy(new File(Paths.cache, name))`. Behavior identical; v0 export path still works.
- **Build state 2026-04-30:** `yarn tsc --noEmit` ✅ clean, `npx expo prebuild --platform ios --clean` ✅ green, `pod install` ✅ 21 pods (incl. VisionCamera, NitroModules, Skia). Ready for `npx expo run:ios --device`.



- `vision-camera@5.0.8` **dropped the `enableFpsGraph` prop** (verified by @FE static d.ts inspection). PERF §6 instrumentation plan and QA TC-PERF-01 both assumed an in-app FPS HUD. Replacement: **Xcode Instruments → Time Profiler + GPU Frame Capture** during Spike A; ship-time fps assertion via custom JS-side `useFrameProcessor` performance counter. Impact: B1 device run protocol updated to require Instruments capture (no hidden corner HUD). PERF report needs §6 amendment in next sweep.
- @FE harness wired (sandbox blocked execution): `src/screens/camera-spike-screen.tsx` (NEW, 182 lines, correct v5 `<SkiaCamera onFrame>` API), `src/services/perf-marks.ts` (NEW, 122 lines, 14 capture marks + 4 cold/warm-start marks), `App.tsx` (route + cold-start marks), `src/screens/HomeScreen.tsx` (`__DEV__` long-press dev entry), `src/types/index.ts` (`CameraSpike` route). Human one-shot needed: `yarn install && yarn tsc --noEmit && npx expo prebuild --platform ios --clean && cd ios && pod install && cd .. && npx expo run:ios --device` per @FE §9.4.

**Key cross-references resolved:**

| Topic | Verdict |
|---|---|
| HEIC/JPEG (FE §4 vs SEC §3.4 vs PERF Q4) | @FE recommendation (HEIC intermediate, JPEG q92 out) satisfies all three. SEC needs EXIF copy regardless (Skia strips). PERF impact: net wash. ✅ Resolved. |
| flash-list dropped | @FE confirms 7 cells doesn't need virtualization. UX wireframe assumption invalid → UX revision needed. ❌ Open. |
| lucide-react-native dropped | @FE proposes Skia path or unicode glyph fallback. UX a11y labels remain valid (role=button etc.) but visual glyph spec needs revision. ❌ Open. |
| `cameraPermissionText` plugin/infoPlist drift (SEC §2.1) | @FE install plan (§0.2) does NOT account for sync — would build with two different strings. Folded into pre-P3 gate S2. ✅ Tracked. |
| CI gates G1-G6 vs QA P0/P1/P2 split | No conflict. PERF G-gates are file/IPA size + iOS deployment target (build-time), QA P-priorities are functional/perf test cases (run-time). Both run in P5 hardening. ✅ Aligned. |
| 9 QA TBDs from §11 | All 9 closed by RA + PERF combined. QA test plan v2 sweep can refresh w/o breaking IDs (§11 of QA plan promised this). |

---

## 10. Cross-Agent Coordination Recap (where each agent's report points)

- @FE Spike A — depends on B1 device run + B2 worklets bump
- @FE Spike B — depends on B1 + fixture. **PM decision 2026-04-30:** synthetic iPad-displayed Macbeth chart for spike (free, immediate); physical X-Rite ColorChecker Passport for ship-gate visual regression in P5 (~$80, procured by @QA before P5 device matrix). Spike B passes if synthetic-fixture mean dE2000 <=2.5 (QA target).
- @FE Spike C — depends on B1 + 20 capture iterations
- @FE P3 capture pipeline — depends on S1 (writeOnly) + S2 (app.json strings) + S3 (EXIF copy) all closed
- @QA visual regression — depends on @FE Spike B passing first, then runs TC-VR per device cell
- @PERF instrumentation `src/services/perf-marks.ts` — wired during P2 by @FE
- @SEC EXIF audit — re-runs after S3 lands to confirm Photos.app shows datetime+camera, no GPS
