# SA Decision Memo — Camera Library

**Decision:** `react-native-vision-camera` v5.0.8 + `react-native-vision-camera-skia` v5.0.8 + `react-native-vision-camera-worklets` v5.0.8. **Min iOS = 15.1** (matches existing Podfile).

**Author:** @SA   **Date:** 2026-04-29   **Status:** Final, unblocks Phase 1.

---

## 1. Context

- iOS-only v1, hobby project, video on roadmap (not v1).
- Stack already locked: Expo SDK 54, RN 0.81.5, React 19.1, new arch ON, `@shopify/react-native-skia` ~1.12.4, `react-native-reanimated` ~4.3, `react-native-worklets` ~0.8.1, `react-native-gesture-handler` ~2.28. Filter pipeline = ColorMatrix via Skia (`src/services/colorMatrix.ts`, `filterService.ts`).
- iOS folder is prebuilt (`ios/` checked in). Adding Cocoapods is fine.

## 2. Comparison

| Axis | vision-camera 5.0.8 | expo-camera 55.0.16 |
|---|---|---|
| Live frame processor (per-frame JS callback at preview fps) | YES — `useFrameProcessor` worklet runs on each preview frame | NO — no per-frame API; only `takePictureAsync`, `recordAsync`, `pausePreview` |
| Skia frame processor integration | YES — first-party `react-native-vision-camera-skia` package; draws Skia ops directly into the preview surface (zero RN→native bridge per frame) | NO native path. Only workaround = render `<Canvas>` overlay over `<CameraView>` with software `ImageFilter` — but Skia overlay can't read camera pixels, so it can only draw on top, not color-grade the actual feed |
| RN 0.81 + new arch (verified 2026-04-29) | YES — v5 is Nitro Modules native (new-arch only); 5.0.0 stable shipped 2026-04-16, 5.0.8 shipped 2026-04-28 | YES — Expo SDK 54 supports new arch by default |
| Video roadmap | YES — first-class `useCameraDevice` + `startRecording` + frame processor for video too. Same filter path will work for video later | YES — `recordAsync`, but no way to bake filter into recorded video frames |
| Full-res still capture + EXIF | YES — `takePhoto()` returns full-sensor RAW/JPEG/HEIC, EXIF + GPS preserved or strippable | YES — `takePictureAsync` returns JPEG, EXIF available via `exif: true` option |
| Focus/zoom/flash/torch | YES — `focus(point)`, `zoom` prop, `flash`, `torch`, exposure, format selection (resolution/fps), HDR, low-light boost | YES — `enableTorch`, `flash`, `autofocus`, `zoom` prop. No per-format selection |
| Expo config plugin | YES — `react-native-vision-camera` ships its own config plugin (`appPlugin: "react-native-vision-camera"`). One-shot prebuild | YES — first-party (`expo-camera` plugin) |
| Maintenance health | Very active — 9 releases in last ~6 weeks (5.0.0 → 5.0.8). Margelo-maintained. Sponsored, well-funded | Active — Expo team owns it. Tracks SDK cadence |
| Known gotchas | (a) v5 requires `react-native-nitro-modules` + `react-native-nitro-image` peer deps; (b) `react-native-worklets` peer is required by `-worklets` package — already on 0.8.1, may need bump; (c) brand-new release line, fewer Stack Overflow hits than v4.x | (a) No frame processor — fundamental ceiling for filtered preview; (b) only way to filter preview = decorative Skia overlay (won't grade actual pixels); (c) `skipProcessing` option mis-orients EXIF on some Sony/Samsung |

Sources verified 2026-04-29:
- npm `react-native-vision-camera@5.0.8`, peer deps: `react-native-nitro-modules`, `react-native-nitro-image` (`npm view react-native-vision-camera`).
- npm `react-native-vision-camera-skia@5.0.8`, peers: `react-native-vision-camera`, `react-native-vision-camera-worklets`, `@shopify/react-native-skia`, `react-native-worklets`, `react-native-reanimated`.
- npm `react-native-vision-camera-worklets@5.0.8`, peers: `react-native-nitro-modules`, `react-native-vision-camera`, `react-native-worklets`.
- VisionCamera podspec on `main` (`packages/react-native-vision-camera/VisionCamera.podspec`) — uses `min_ios_version_supported` (Expo default 15.1).
- npm `expo-camera@55.0.16` (latest, published ~1 week ago).
- Expo Camera docs (`https://docs.expo.dev/versions/latest/sdk/camera.md`) — searched for "frame", "skia", "process", "onFrame": zero matches for live frame callback.
- vision-camera releases page (`https://github.com/mrousavy/react-native-vision-camera/releases`) — v5.0.0 tag 2026-04-16, v5.0.8 tag 2026-04-28.

## 3. Why expo-camera Loses

Concretely: the `filterService` / `colorMatrix` pipeline operates by feeding a `ColorMatrix` into a Skia `<ColorMatrix>` filter inside a Skia `<Canvas>`. To grade the LIVE preview at 30fps, something has to take each camera frame and route it through that Skia filter every frame.

`expo-camera`'s `CameraView` is a native `UIView` that owns its own preview layer; it exposes no `onFrame` / `frameProcessor` / `pixelBuffer` callback. The documented surface is: facing, flash, torch, autofocus, zoom, mute, mode, `takePictureAsync`, `recordAsync`, `pausePreview`, `resumePreview`, barcode scanner. None give per-frame pixel access in JS or worklet.

Workaround would be to put a `<Canvas>` overlay on top of `<CameraView>` and draw a tinted blend layer — but that's a decorative tint, not a color matrix applied to actual pixels. Preview look will diverge from captured-then-graded image, busting risk R3 (preview-vs-capture color match) by design.

For video on roadmap: even if we shipped v1 with expo-camera + decorative overlay, v2 video would need to bake the filter into recorded frames. expo-camera has no path to that. We would have to migrate to vision-camera anyway — so the only question is whether to migrate now or after writing throwaway code. Migrate now.

## 4. Architecture Sketch

```
┌──────────────────────────────────────────────────────────────────────────┐
│  CameraScreen                                                            │
│                                                                          │
│   ┌─────────────────────────────────────────────────────────────────┐    │
│   │  <Camera                         (vision-camera 5)              │    │
│   │     device={device}                                             │    │
│   │     isActive                                                    │    │
│   │     photo                                                       │    │
│   │     enableFpsGraph={__DEV__}                                    │    │
│   │     frameProcessor={skiaFrameProcessor}    ← per-frame worklet  │    │
│   │  />                                                             │    │
│   └─────────────────────────────────────────────────────────────────┘    │
│                          │                                               │
│                          │ each frame (30fps)                            │
│                          ▼                                               │
│   ┌─────────────────────────────────────────────────────────────────┐    │
│   │  useSkiaFrameProcessor (from react-native-vision-camera-skia)   │    │
│   │  ────────────────────────────────────────────────────────────   │    │
│   │  const matrix = activePresetMatrix.value  (Reanimated SharedV)  │    │
│   │  const cf = Skia.ColorFilter.MakeMatrix(matrix)                 │    │
│   │  const paint = Skia.Paint(); paint.setColorFilter(cf)           │    │
│   │  frame.render(paint)        ← draws into preview surface direct │    │
│   └─────────────────────────────────────────────────────────────────┘    │
│                                                                          │
│   ┌──────────────┐    ┌───────────────┐    ┌────────────────────────┐    │
│   │ PresetStrip  │───▶│ activePreset  │───▶│ buildColorMatrix(adj)  │    │
│   │ (FlashList)  │    │ SharedValue   │    │ from colorMatrix.ts    │    │
│   └──────────────┘    └───────────────┘    └────────────────────────┘    │
│                                                                          │
│   Shutter ──▶ camera.takePhoto({ flash, qualityPrioritization:'speed' }) │
│              │                                                           │
│              ▼                                                           │
│      photo.path (full-res JPEG, EXIF preserved)                          │
│              │                                                           │
│              ▼                                                           │
│      Skia.Image.MakeImageFromEncoded(file://photo.path)                  │
│              │                                                           │
│              ▼                                                           │
│      Offscreen Surface ── draw image with SAME ColorMatrix paint         │
│              │                                                           │
│              ▼                                                           │
│      surface.makeImageSnapshot().encodeToBytes('jpeg', 0.92)             │
│              │                                                           │
│              ▼                                                           │
│      expo-file-system  →  expo-media-library.saveToLibraryAsync          │
└──────────────────────────────────────────────────────────────────────────┘
```

**Key invariant for R3 (preview ↔ capture color match):**
- `buildColorMatrix(adj)` is the SINGLE source of the 20-number matrix.
- Preview frame processor reads it via Reanimated `SharedValue` (worklet-safe).
- Capture pipeline reads the SAME matrix (JS thread) and applies it via the SAME `Skia.ColorFilter.MakeMatrix(matrix)` API.
- Skia uses identical math on CPU/GPU paths → outputs match within JPEG quantization noise (well under delta-E 5 success target).
- Differences will only come from: (a) preview is sub-sampled (e.g. 1280x720) vs capture is 12MP — color matrix is per-pixel and resolution-invariant, so this is fine; (b) iOS `AVCaptureSession` may apply auto-exposure/white-balance differently between preview format and photo format — handle by setting `photoQualityBalance` on Camera and locking WB on capture if drift observed in @QA spike.

**Hooks/components used in pages (matches stack):**
- From `react-native-vision-camera`: `Camera` (component), `useCameraDevice`, `useCameraPermission`, `useCameraFormat`.
- From `react-native-vision-camera-skia`: `useSkiaFrameProcessor`.
- From `react-native-reanimated`: `useSharedValue`, `useDerivedValue`.
- From `@shopify/react-native-skia`: `Skia.ColorFilter.MakeMatrix`, `Skia.Paint`, `Skia.Surface.Make`, `Skia.Image.MakeImageFromEncoded`.

## 5. Native Config Impact

### `package.json` add:
```
"react-native-vision-camera": "5.0.8",
"react-native-vision-camera-skia": "5.0.8",
"react-native-vision-camera-worklets": "5.0.8",
"react-native-nitro-modules": "0.35.6",
"react-native-nitro-image": "0.14.0"
```
(also bump `react-native-worklets` if peer-dep check warns — currently on 0.8.1; 0.9+ may be required, run `expo install --check` after install.)

### `app.json` plugins block — add:
```jsonc
"plugins": [
  "expo-image-picker",
  "expo-media-library",
  [
    "react-native-vision-camera",
    {
      "cameraPermissionText": "BinoCamera needs camera access to capture photos with film filters.",
      "enableMicrophonePermission": false,         // flip true when video lands
      "enableLocation": false                       // GPS off — privacy default
    }
  ]
]
```

### `app.json` ios.infoPlist — add:
```jsonc
"NSCameraUsageDescription": "BinoCamera uses the camera to capture photos with film filters."
// add NSMicrophoneUsageDescription only when video phase ships
```

### Prebuild
- Yes, re-run prebuild: `npx expo prebuild --platform ios --clean` then `cd ios && pod install`. The vision-camera config plugin patches `Info.plist` and links Nitro Modules' Cocoapods.
- Min iOS = **15.1** (already set in Podfile via `podfile_properties['ios.deploymentTarget']`). Justification: (a) Expo SDK 54 baseline; (b) Skia + Reanimated 4 already require modern Metal stack; (c) iOS 15 covers >97% of active devices in 2026; (d) bumping to 16 buys nothing the camera path needs and excludes iPhone 6s/7/SE-1 owners. New arch is fully supported on 15.1.

## 6. Open Follow-ups (FE prototype must validate)

1. **Spike: Skia frame processor at 30fps on iPhone 12** — wire `useSkiaFrameProcessor` with a no-op render and an identity ColorMatrix render; confirm `enableFpsGraph` shows ≥28fps sustained for 60s. Owner: @FE. Blocks: P2.
2. **Spike: preview ↔ capture color drift** — capture a Macbeth chart (or any flat-lit scene) under a known preset, compare on-screen preview pixels vs saved JPEG pixels via delta-E. Target ≤5. Owner: @QA. Blocks: P3 sign-off.
3. **`react-native-worklets` version bump** — confirm 0.8.1 satisfies vision-camera-worklets@5.0.8 peer; if not, bump to 0.9+ and re-test reanimated 4 compat.
4. **Nitro Modules cold-start size hit** — measure IPA delta after install. Hobby project, not blocking, but log it.
5. **HEIC vs JPEG output** — vision-camera supports HEIC on iOS via `photoCodec`; decide v1 default. Smaller files but Editor must read HEIC (Skia 1.12 does).

## 7. Unresolved Questions

- Does the user want a tap-to-record-video stub in v1 UI (greyed-out) to set expectations, or hide it entirely until video ships?
- Front-cam path: `useSkiaFrameProcessor` works on front cam, but mirroring policy needs a UX call (industry default = preview mirrored, save un-mirrored).
- When video phase lands, do we re-encode through Skia per-frame (heavy) or use a CIFilter passthrough on `AVAssetWriter`? Out of scope for this memo — flag for a future ADR.
