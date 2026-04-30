# PERF Budgets — Live Camera Capture w/ Film Filter

**Author:** @PERF  **Date:** 2026-04-30  **Status:** Final, unblocks @FE spike work-plan and @QA test plan
**Anchor device:** iPhone 12 mini (A14, 4 GB RAM, 5.4" 60 Hz). Worst supported per plan §6.
**Refs:** plan §6 success, plan R5 asset cap, plan Q10 IPA cap, SA §4 arch + §6.4 Nitro cold-start, UX Q3 thumbnail strategy.

---

## 1. Latency & Frame-Rate Budgets

| ID | Metric | Target | Floor (warn) | Hard fail | Rationale |
|---|---|---|---|---|---|
| L1 | Preview fps, sustained | 30 fps | 28 fps for >=2 s | <24 fps for >=2 s | Plan §6 locks 30 target / 24 floor. iOS preview formats expose 30/60; pinning 30 saves ~30% GPU + battery vs 60 with no perceptual loss for stills viewfinder. |
| L2 | Preview fps, p1 (worst frame) | <=50 ms | <=66 ms (2 frames) | >100 ms (3+ frames) | One dropped frame is invisible; 3+ shows as judder. Backstop for jank during preset switch / focus pulse. |
| L3 | Capture-to-saved (shutter tap → `saveToLibraryAsync` resolved), p95 | <=2.0 s | <=2.5 s | >3.5 s | Plan §6 = 2.5 s. Internal target tighter to leave headroom. Breakdown: AVCapturePhoto 200-400 ms, decode 100 ms, Skia offscreen draw 12 MP ~300-600 ms, JPEG encode q0.92 ~400-700 ms, file write 100-200 ms, MediaLibrary insert 150-300 ms. |
| L4 | Capture-to-saved p50 | <=1.5 s | <=2.0 s | n/a | UX expects "snappy". Sub-2 s p50 keeps shooting cadence ~1 photo / 2 s. |
| L5 | Shutter-tap → flash-anim first frame on screen | <=100 ms | <=150 ms | >200 ms | Per ask. Below the 100-ms perception threshold (Doherty). Anim driven by Reanimated worklet — no JS round-trip. |
| L6 | Preset snap (cell tap/snap) → first preview frame with new matrix | <=33 ms (1 frame @ 30 fps) | <=66 ms (2 frames) | >100 ms | Per ask. Achievable because activePresetMatrix is a Reanimated SharedValue; frame processor reads it next frame, no JS bridge. |
| L7 | Cold start → viewfinder visible (first non-black preview frame) | <=2.0 s | <=2.5 s | >3.5 s | Per ask. Includes RN/Hermes init + Nitro Modules link + AVCaptureSession startRunning (typ 400-900 ms on iPhone 12 mini). SA §6.4 flagged Nitro cold-start hit — measured impact must fit. |
| L8 | Warm start (app backgrounded < 5 min, foreground → viewfinder) | <=400 ms | <=800 ms | >1200 ms | Per ask. AVCaptureSession is paused not torn down; restart is fast. |
| L9 | Tap-to-focus → AF lock confirmed | <=600 ms | <=1000 ms | >1500 ms | Hardware-bound (CMOS PDAF). Reticle anim already 800 ms total per UX State 5; keep AF inside reticle hold window. |
| L10 | Pinch-to-zoom slider response | <=16 ms | <=33 ms | >50 ms | Reanimated worklet → vision-camera `zoom` prop. Independent of frame processor. |
| L11 | Post-capture review screen mount | <=300 ms | <=500 ms | >800 ms | Photo already on disk; just `<Image source={uri}>`. |
| L12 | Editor route from review (Edit tap → EditorScreen interactive) | <=600 ms | <=1000 ms | >1500 ms | Reuses existing editor, full-res image decode dominates. |

**Frame-time budget breakdown for L1 (30 fps = 33.3 ms/frame):**

| Stage | Budget | Notes |
|---|---|---|
| Camera frame delivery (AVFoundation → Nitro) | ~5 ms | Native, not measurable from JS. |
| `useSkiaFrameProcessor` worklet entry | <=1 ms | Worklet thread; bridge cost ~zero. |
| Read `activePresetMatrix` SharedValue | <=0.1 ms | In-memory atomic. |
| `Skia.ColorFilter.MakeMatrix` | <=2 ms | Cheap; consider memoize-by-matrix-hash if profiler shows allocation churn. |
| `frame.render(paint)` (GPU) | <=15 ms | Single draw call, ColorMatrix is one Metal pass. Headroom for grain/dust shaders. |
| Compositor + display | ~5 ms | iOS owns this. |
| **Slack** | **~5 ms** | **Reserve for grain shader (R5 procedural), focus reticle overlay, scrim.** |

If grain shader exceeds 5 ms slack, gate it behind a "high-quality grain" toggle (default off on iPhone 12 mini, on for 14/15 Pro).

---

## 2. Memory Budgets

Anchor = iPhone 12 mini (4 GB physical, ~2.0 GB available to app before iOS jetsam pressure on a foreground camera app — measured baseline for similar AVCaptureSession + Skia apps).

| Component | Target | Hard ceiling | Notes |
|---|---|---|---|
| App baseline (RN + Hermes + Reanimated + Skia) | <=80 MB | 100 MB | Matches existing BinoCamera editor baseline; vision-camera adds ~5-10 MB resident. |
| AVCaptureSession (preview + photo outputs configured) | <=60 MB | 90 MB | iOS-managed pixel buffer pool. We don't control directly; choose preview format wisely (1280x720 vs 1920x1080) — 720p saves ~20 MB. |
| Skia frame processor working set | <=40 MB | 60 MB | One GPU surface @ preview resolution + ColorFilter. No per-frame allocation. |
| 7x cached preset thumbnails (UX Q3) | <=8 MB | 14 MB | 7 surfaces × 64×64pt × 3x density = 192×192 px × 4 bytes RGBA = ~150 KB each = ~1 MB total. Budget gives 8 MB cushion for the source sample image (decoded ~5 MB at 1024×1024 RGBA8) + Skia surface overhead. |
| Capture-time spike (12 MP decode + offscreen Skia surface + JPEG encode buffer) | <=180 MB | 250 MB | 12 MP RGBA8 = 48 MB raw × 2 (input image + offscreen surface) + JPEG encoder ~30 MB. Single-shot, freed on capture complete. **Must release sample image surface during capture if ceiling hit** (see Risk M1). |
| **Total resident, idle viewfinder** | **<=200 MB** | **280 MB** | Sum of baseline + AV + Skia + thumbs. |
| **Total peak during capture** | **<=380 MB** | **450 MB** | Idle + capture spike. iPhone 12 mini foreground jetsam typically fires ~600-700 MB; 450 MB leaves margin. |

**Risk M1 — capture spike on 12 mini:** if peak crosses 450 MB, mitigation order: (a) downscale capture to 8 MP (lose plan acceptance "full-res 12 MP"), (b) tile the offscreen draw (chunked Skia render — ~2x slower but halves peak), (c) gate HEIC encoding (smaller buffer than JPEG temp). Ship with (b) reserved as fallback; activate via remote flag if crash analytics show OOM.

**Risk M2 — preset thumbnail leak:** `<PresetThumbnail>` Skia snapshots must `Surface.dispose()` on unmount. Add @QA test: navigate Camera → Home → Camera 50x, watch resident memory; flat or trending? Trend = leak.

---

## 3. Bundle / IPA Size (Open Q10 resolution)

**Recommendation: IPA total cap = 60 MB.** Rationale below.

### Pre-install baseline (current state)

Need measurement. Acceptance for FE spike #1: build current `master` IPA (Release config, archive, App Store sign), record `du -sh BinoCamera.ipa` AND uncompressed app slice (the Thinned, ad-hoc-distributable bundle for iPhone 12 mini target). Expected: 25-35 MB based on Expo SDK 54 + Skia + Reanimated + RN 0.81.

### Post-install delta (vision-camera + Skia + Worklets + Nitro)

Estimated additions (binary contributions, ARM64 thinned, Release):

| Library | Estimated size | Source |
|---|---|---|
| `react-native-vision-camera` 5.0.8 (VisionCamera.framework) | 4-6 MB | Margelo binaries — frame processor runtime + AVFoundation wrappers |
| `react-native-vision-camera-skia` 5.0.8 | 0.5-1 MB | Thin wrapper, uses host Skia |
| `react-native-vision-camera-worklets` 5.0.8 | 0.5-1 MB | Worklet bridge |
| `react-native-nitro-modules` 0.35.6 | 2-4 MB | Codegen + JSI runtime |
| `react-native-nitro-image` 0.14.0 | 1-2 MB | Image type bindings |
| **Total native delta** | **8-14 MB** | |

JS bundle delta (Hermes bytecode): ~150-300 KB for the new components + hooks.

### Cap allocation (60 MB IPA target)

| Slice | Target | Hard ceiling |
|---|---|---|
| Pre-camera baseline | <=35 MB | 40 MB |
| Camera native delta | <=14 MB | 18 MB |
| Camera JS delta | <=0.5 MB | 1 MB |
| Asset budget (R5) | <=2 MB | 2.5 MB |
| App icons + splash | <=1 MB | 1.5 MB |
| Slack | ~7 MB | — |
| **TOTAL IPA** | **<=55 MB** | **60 MB** |

App Store cellular-download limit is currently 200 MB; we are well under. The reason to cap tight is: cold-start time correlates roughly with binary size on iOS (slice load time), and SA §6.4 already flagged Nitro cold-start risk. Each MB of IPA buys ~5-15 ms of cold start on flash-bound devices.

### Action

- @FE spike: emit `du -sh` of pre-vision-camera IPA before installing the libraries, and post-install. Record both numbers in `reports/fe-spike-results.md`.
- If post-install delta > 18 MB, audit whether `react-native-nitro-image` is actually used by the camera path (it's a peer dep but may be tree-shakable). If unused, file upstream for optional install.

---

## 4. Asset Budget (R5: <=2 MB total)

Plan R5 mandates procedural shaders for grain (no PNG overlays). Allocation:

| Asset | Path | Budget | Notes |
|---|---|---|---|
| Preset sample image (UX Q3) | `assets/preset-sample.jpg` | <=400 KB | UX Q3 said ~30 KB; that's optimistic for an image with skin/greens/sky/neutral that compresses to readable quality. Allow up to 400 KB JPEG q0.85, 1024x1024. **Hard fail >800 KB.** |
| Grain shader source | inline TS string | 0 KB (compiled) | Procedural per R5. ~2-4 KB of GLSL/SkSL — counts as JS, not asset. |
| Dust/scratch shader source | inline TS string | 0 KB | Procedural per R5. v1.1 if at all. |
| App icon set (already shipped) | `assets/icon.png`, `assets/adaptive-icon.png`, `assets/favicon.png`, `assets/splash-icon.png` | ~600 KB existing | Audit: each PNG should be <=200 KB after pngquant. Re-export if any exceeds. |
| Camera UI icons (Lucide) | bundled in `lucide-react-native` (vector) | 0 KB asset (JS) | Already in stack per UX. |
| **Total assets** | | **<=2.0 MB** | Per R5. |

**Rule:** No new PNGs in `assets/` for the camera epic. Anything decorative is a Skia draw call or Lucide icon. Enforced via @QA file-size check in CI gate (see §6).

---

## 5. Instrumentation Plan

### 5.1 In-app, dev-only

| What | API | Where | Gate |
|---|---|---|---|
| Live fps overlay | `<Camera enableFpsGraph={__DEV__} />` (already in SA arch) | CameraScreen | `__DEV__` only — never ships |
| Frame processor profiler | `console.log(frame.timestamp - lastTimestamp)` rolling avg | inside `useSkiaFrameProcessor`, sampled every 30 frames | `__DEV__ && PERF_TRACE` env flag |
| React render trace | React DevTools Profiler (Highlight updates when re-rendered) | Manual during dev | dev only |
| Reanimated worklet timing | `_WORKLET ? performance.now() : Date.now()` marks before/after matrix read | `useSkiaFrameProcessor` body | `__DEV__` |
| Memory snapshot | Xcode Instruments — Allocations + Leaks | during @QA scripted runs | dev/QA only |
| GPU trace | Xcode Metal frame capture (Cmd+Opt+P) | manual on capture frame + idle frame | dev only |

### 5.2 Custom marks for capture pipeline

Wrap each capture stage in a perf mark. Use a tiny module `src/services/perf-marks.ts` (new):

```
mark('capture.shutter_tap')
mark('capture.takePhoto.start')   // before camera.takePhoto()
mark('capture.takePhoto.end')     // photo path returned
mark('capture.skia.decode.start')
mark('capture.skia.decode.end')
mark('capture.skia.draw.start')
mark('capture.skia.draw.end')
mark('capture.encode.start')
mark('capture.encode.end')
mark('capture.fs.write.start')
mark('capture.fs.write.end')
mark('capture.medialib.save.start')
mark('capture.medialib.save.end')   // L3 stops here
mark('capture.review_mounted')      // L11
```

In `__DEV__` mode, log table on capture complete. In Release: gated behind `EXPO_PUBLIC_PERF_TELEMETRY=1` env var (off by default — hobby project, no analytics backend per plan).

### 5.3 Cold/warm start

- `index.ts` writes `mark('app.js_start')` as first line.
- `App.tsx` `useEffect(()=>mark('app.first_render'),[])`.
- `CameraScreen` mount + `<Camera onInitialized>` callback → `mark('camera.session_started')` and `mark('camera.first_frame')` (first frame processor invocation).
- L7 = `camera.first_frame - app.js_start`.
- For L8 (warm start), use `AppState` listener: on `active` → mark, on first frame → mark.

### 5.4 Where data lands

- **Dev:** Metro console + Flipper (if installed) Performance plugin.
- **QA runs:** structured JSON dumped to `~/Documents/perf/{date}-{run-id}.json` via `expo-file-system`. @QA copies via Files app for spreadsheet rollup. No backend.
- **Release:** disabled by default. If we ever ship telemetry, route through the same marks module — single integration point.

### 5.5 React DevTools profiler usage

For component re-render audits:
- Profile a 10-s session of preset swiping — `<PresetStrip>` should re-render only the cells that changed selected state.
- Profile shutter tap → review screen — `<CameraViewfinder>` MUST NOT re-render (frame processor is independent of React tree).
- Flag any component re-rendering >1x per preset change as a perf bug.

---

## 6. Regression Gates (CI)

CI script `scripts/perf-gate.sh` runs after release build. Fails build (exit 1) on hard fails, warns (exit 0 + annotate) on floor breaches.

### Hard-fail gates (block merge)

| Gate | Check | Source |
|---|---|---|
| G1 | IPA size > 60 MB | post-archive `du -sh` |
| G2 | Asset dir > 2 MB | `du -sh assets/` |
| G3 | Any single PNG in assets/ > 500 KB | `find assets -name '*.png' -size +500k` |
| G4 | JS bundle (Hermes bytecode) > 4 MB | post-Hermes compile size check |
| G5 | New PNG added under `assets/grain*` or `assets/dust*` (R5 violation) | git diff vs main |
| G6 | Min iOS deployment target moved off 15.1 without ADR | grep Podfile |

### Warn-only gates (annotate PR, don't block)

| Gate | Check | Source |
|---|---|---|
| W1 | IPA size grew >5% vs main | compare prev artifact |
| W2 | Pre-vision-camera baseline drifted >10% vs locked baseline | ditto |
| W3 | Any asset PNG > 200 KB | suggest pngquant |

### Device-tier gates (manual QA, not CI)

These can't run in CI without a device farm. @QA owns. Failure of any of these blocks the release tag, not the PR merge.

| Gate | Check | Device |
|---|---|---|
| D1 | L1 (sustained 30 fps) holds for 60 s recording | iPhone 12 mini |
| D2 | L3 p95 <=2.5 s over 20 captures | iPhone 12 mini |
| D3 | Memory peak <=450 MB during 20 rapid captures | iPhone 12 mini Instruments |
| D4 | No leaks: 50x screen-mount cycle keeps resident memory flat (delta <=20 MB) | iPhone 12 mini |
| D5 | Cold start <=2.5 s (10 cold launches median) | iPhone 12 mini |
| D6 | Battery drain budget (see §7) | iPhone 12 mini |

---

## 7. Battery Drain Estimate (Stretch)

5-minute continuous viewfinder session, screen on, brightness 50%, no capture, no flash.

**Estimation method:** sum of measured-elsewhere component draws.

| Component | Draw | Notes |
|---|---|---|
| OLED display @ 50% bright (5.4") | ~600 mW | iPhone 12 mini display panel measurements (3rd-party teardowns) |
| Rear camera CMOS + ISP | ~700 mW | AVCaptureSession active w/ photo+preview outputs |
| GPU @ 30 fps Skia ColorMatrix pass | ~400 mW | Single Metal pass, well below GPU TDP. Higher (~700 mW) if grain shader on. |
| CPU (Hermes idle + Reanimated worklets) | ~150 mW | Worklets are cheap; main JS thread mostly idle |
| Other (SoC, mem, radios off) | ~250 mW | Cellular/Wi-Fi assumed idle |
| **Total** | **~2.1 W** | |

iPhone 12 mini battery = 8.57 Wh.
- Continuous viewfinder runtime estimate: 8.57 Wh / 2.1 W ≈ **4.1 hours**.
- **5-minute session draw:** 2.1 W × (5/60) h = 0.175 Wh = **~2% of battery**.

**Budget:** <=3% per 5-min viewfinder session on iPhone 12 mini at 50% brightness, no flash.

**Validation:** @QA runs Xcode Instruments → Energy Log on a device unplugged for >=10 min beforehand. Capture energy impact rating; expect "High" (cameras always rate High in iOS). Compare wattage curve to budget. Spot-check via `MXMetricKit` if we ship analytics later.

**Thermal:** vision-camera frame processor + Skia + AVCapture is a known thermal load. iPhone 12 mini throttles at ~38°C device temp (~10-12 min sustained shooting in 25°C ambient). Budget: no throttle inside 5 min at 25°C. If throttling observed earlier, drop preview to 24 fps (still inside L1 floor) automatically.

---

## 8. Coordination Asks

- **@FE:** wire `enableFpsGraph={__DEV__}` and the perf-marks module in P2. Run G1 (IPA size pre/post install) in spike. Report L1, L3, L7 numbers in `fe-spike-results.md`.
- **@QA:** add D1-D6 to test plan. Provide CSV template for L3 capture-latency rolling p50/p95 across 20 captures × 3 presets.
- **@SA:** confirm 60 MB IPA cap is acceptable; flag if v2 video lands w/ HDR / 60 fps that needs a re-cap.
- **@BUILD (none yet — implicit @FE):** in `metro.config.js` and `babel.config.js`, ensure Hermes is on for Release (it should be by default in Expo SDK 54). Confirm in spike.
- **@SEC:** budgets assume EXIF GPS off (per SA §5 `enableLocation: false`). If @SEC mandates EXIF strip via post-encode pass, that adds ~50-150 ms to L3 — re-budget needed.
- **@UX:** Q3 sample image source — if the chosen sample is >400 KB JPEG, gate G3-equivalent fires. Coordinate with @PERF before commit.

---

## 9. Unresolved Questions

1. **Pre-vision-camera IPA baseline — actual number.** Estimate (25-35 MB) is informed but not measured. Blocks G1 calibration. @FE to measure during spike.
2. **Sample image source under R5 (<=400 KB).** UX flagged need for CC0 with skin+greens+sky+neutral. PM-side ask. If sample exceeds 400 KB at acceptable quality, do we relax R5 to 2.5 MB or downscale sample to 768×768?
3. **Grain shader cost on iPhone 12 mini.** Estimate of "~5 ms within slack" is theoretical. Real number from spike will determine whether grain is default-on or device-tier-gated.
4. **HEIC vs JPEG on encode-time L3.** Plan Q5 still open. HEIC encode is ~30% slower on iPhone 12 mini A14 (HEVC vs JPEG hw paths) but produces ~50% smaller files. Affects L3 budget by ~150 ms either way. Need @FE call.
5. **Front-cam fps parity.** vision-camera front cam on iPhone 12 mini delivers 30 fps but `format` selection is more constrained. Confirm L1 holds on front cam in spike, or scope L1 to rear-cam-only.
6. **Memory ceiling validation.** 450 MB hard ceiling for iPhone 12 mini is a margin estimate. iOS jetsam thresholds vary by foreground state and OS version. @QA Instruments run is the source of truth.
7. **Reanimated 4 + Worklets 0.8.1 vs 0.9 peer-dep impact on bundle/JS size.** SA §6 flagged the bump. If 0.9 lands a bigger JS runtime, reflect in G4 calibration.
8. **CI runner — does CI build + archive iOS, or only typecheck/lint?** G1, G4 require an actual archive step in CI. If CI is JS-only, G1 becomes a manual pre-release gate, not a per-PR gate. Need confirmation from whoever owns CI (no @BUILD agent dispatched yet).
