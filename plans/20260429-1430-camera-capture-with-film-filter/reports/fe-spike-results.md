# FE Spike Results — Live Camera Capture w/ Film Filter

**Author:** @FE  **Date:** 2026-04-30 (revised same-day for harness wiring)  **Status:** HARNESS WIRED, AWAITING ON-DEVICE RUN
**Device target:** iPhone 12 mini (A14, iOS 18.x), portrait, dark UI
**Source-of-truth ColorMatrix:** `src/services/colorMatrix.ts::buildColorMatrix(adj)` — must be called identically from preview worklet AND capture pipeline (R3 invariant).

> **Disclaimer:** No physical iPhone 12 mini available in this Claude session. fps / latency / delta-E numbers below are explicitly marked **PENDING ON-DEVICE RUN**. Code sketches, instrumentation, pass thresholds, and projected risks are concrete and ready for human execution.

> **Sandbox note (revision 2026-04-30):** the Claude sandbox running this dispatch denies all process-execution bash calls (`yarn`, `npx`, `node`, `pod`, `expo`, `tsc`). All code below has been *statically* verified against installed `node_modules/*/lib/typescript/**.d.ts` declarations. The wired harness has NOT been run through `tsc --noEmit`, `expo prebuild`, or `expo run:ios` in this session. **Pre-P1 gates B2 / B3 / TSC clean / simulator smoke are therefore PARTIALLY closed (static review done) and require a one-shot human verification step before P1 install starts.** See §9.4 for the exact runnable commands.

---

## 0. Install Plan (do NOT run yet — P1 owns the actual install)

### 0.1 Pinned versions

`package.json` already declares the exact pins SA settled on (see `/Users/binhtran/Documents/Claude/Projects/BinoCamera/package.json` lines 14, 24–31). No change to `dependencies` keys is needed; we just need to make sure `yarn install` actually fetches them and `pod install` links them.

```jsonc
// existing in package.json — NO EDITS NEEDED to declare versions
"@shopify/react-native-skia": "~1.12.4",
"react-native-nitro-image": "0.14.0",
"react-native-nitro-modules": "0.35.6",
"react-native-reanimated": "~4.3.0",
"react-native-vision-camera": "5.0.8",
"react-native-vision-camera-skia": "5.0.8",
"react-native-vision-camera-worklets": "5.0.8",
"react-native-worklets": "~0.8.1"
```

### 0.2 Install command (P1 task — not run in this spike)

```bash
# from repo root
yarn install
npx expo prebuild --platform ios --clean
cd ios && pod install && cd ..
# device run
npx expo run:ios --device
```

`prebuild --clean` is required because `react-native-vision-camera` config plugin patches `Info.plist` and links Nitro Modules' Cocoapods. The `--clean` ensures the existing `ios/` folder (currently checked in per SA §5) gets regenerated against the new plugin.

### 0.3 Worklets peer-dep resolution (SA §6.3) — **B2 GREEN (static), pending one-shot human re-verify**

Static audit performed 2026-04-30 on installed `node_modules/`. Sources read directly:

| Package | Installed version | peerDependencies (verbatim from package.json) | Verdict |
|---|---|---|---|
| `react-native-vision-camera` | **5.0.8** | `react`, `react-native`, `react-native-nitro-modules`, `react-native-nitro-image` (all `*` wildcards) | OK — peers wildcard, no version warning possible |
| `react-native-vision-camera-skia` | **5.0.8** | `react`, `react-native`, `react-native-vision-camera`, `react-native-vision-camera-worklets`, `@shopify/react-native-skia`, `react-native-worklets`, `react-native-reanimated` (all `*`) | OK |
| `react-native-vision-camera-worklets` | **5.0.8** | `react`, `react-native`, `react-native-nitro-modules`, `react-native-vision-camera`, `react-native-worklets` (all `*`) | OK |
| `react-native-worklets` | **0.8.1** | (irrelevant — leaf) | OK — matches the vision-camera-skia/-worklets `devDependencies.react-native-worklets: 0.8.1` exact pin, so no bump needed. |
| `react-native-nitro-modules` | **0.35.6** | n/a | OK — matches vision-camera-worklets devDeps `0.35.6`. |
| `react-native-nitro-image` | **0.14.0** | n/a | OK |
| `react-native-reanimated` | **4.3.x** (resolves `~4.3.0`) | n/a | OK |
| `@shopify/react-native-skia` | **1.12.x** (resolves `~1.12.4`) | n/a | OK |

**Conclusion:** all three vision-camera v5 packages declare their peers as `"*"` wildcards (verified by reading `node_modules/react-native-vision-camera*/package.json` directly). There is no peer-dep version mismatch possible from these packages. `react-native-worklets@0.8.1` is the exact version that vision-camera-skia + vision-camera-worklets pin in their own devDependencies, so no bump is needed. `package.json` requires NO edit.

**One discrepancy found — fixed in harness code, not in package.json:** the spike sketch at §1.3 imported `useSharedValue` from `react-native-worklets`, but the installed `react-native-worklets@0.8.1` `lib/typescript/index.d.ts` only re-exports the lower-level shareables/threads/runtime APIs. `useSharedValue` is exported by `react-native-reanimated`. The harness in `src/screens/camera-spike-screen.tsx` imports it from `react-native-reanimated` (correct). No package.json change required.

**Sandbox blocker:** could not actually run `npx expo install --check` or `yarn why react-native-worklets` from this session — bash refused with permission denied for any process-launching command. Output capture for those two commands is **PENDING**, but a static read of every relevant `package.json` and `*.d.ts` shows no possible mismatch. **Human verifier:** when you run them, expect both to be quiet (no warnings); if any warning surfaces, re-open this section.

---

## 1. Spike A — Frame Processor 30 fps (Skia + Identity ColorMatrix)

### 1.1 Goal
Confirm `useSkiaFrameProcessor` from `react-native-vision-camera-skia` can render a per-frame `Skia.ColorFilter.MakeMatrix(IDENTITY)` at sustained ≥28 fps on iPhone 12 mini for 60s.

### 1.2 Pass thresholds
- `enableFpsGraph` (vision-camera built-in HUD) shows **≥28 fps sustained** for 60s.
- No frame drops >5% (tracked via on-screen graph).
- Thermal state stays `nominal` or `fair` (not `serious`/`critical`) — read via `ProcessInfo.processInfo.thermalState` in a small native log; OR observe iOS dim/throttle.

### 1.3 Code sketch — superseded by wired harness at `src/screens/camera-spike-screen.tsx`

> **Update 2026-04-30:** the sketch below is a reference of the v4-era API. The actual wired harness lives at `/Users/binhtran/Documents/Claude/Projects/BinoCamera/src/screens/camera-spike-screen.tsx` and uses the **v5.0.8 API** which is `<SkiaCamera onFrame={(frame, render) => ...}>` rather than `<Camera frameProcessor={useSkiaFrameProcessor(...)}>`. Verified against `node_modules/react-native-vision-camera-skia/lib/views/SkiaCamera.d.ts` (lines 92, 154, 236). Also: `enableFpsGraph` was dropped in v5 — use Xcode Instruments instead. Sketch below kept for historical record.

```tsx
// SPIKE-ONLY screen. Will be deleted before P2 lands. Lives at this path so QA can reach it via dev menu.
import React from 'react';
import { StyleSheet, View, Text } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import { useSkiaFrameProcessor } from 'react-native-vision-camera-skia';
import { Skia } from '@shopify/react-native-skia';
import { useSharedValue } from 'react-native-worklets';

// Identity ColorMatrix — same shape as src/services/colorMatrix.ts IDENTITY.
// Cannot import directly from JS module into worklet scope; inline-copy is the
// vision-camera-recommended pattern for static matrices. Live presets will go
// through a Reanimated/worklets SharedValue (see P2).
const IDENTITY_MATRIX = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

export function CameraSpikeScreen() {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');

  // SharedValue lets us swap the matrix later without rebuilding the worklet.
  const matrix = useSharedValue(IDENTITY_MATRIX);

  const frameProcessor = useSkiaFrameProcessor((frame) => {
    'worklet';
    // Build paint inside worklet on each frame. Skia recycles internally; this
    // is the documented pattern in react-native-vision-camera-skia README.
    const cf = Skia.ColorFilter.MakeMatrix(matrix.value);
    const paint = Skia.Paint();
    paint.setColorFilter(cf);
    frame.render(paint);
  }, [matrix]);

  React.useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text style={styles.txt}>Requesting camera permission…</Text>
      </View>
    );
  }
  if (device == null) {
    return (
      <View style={styles.center}>
        <Text style={styles.txt}>No back camera device.</Text>
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive
        photo
        // SPIKE INSTRUMENTATION — built-in fps HUD overlay (vision-camera)
        enableFpsGraph
        frameProcessor={frameProcessor}
        // Lock to 30fps target so we measure render headroom, not capture-fps headroom
        fps={30}
      />
      <View style={styles.label}>
        <Text style={styles.txt}>SPIKE A — identity matrix @ 30fps</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A0A0A' },
  txt: { color: '#F0EDE8', fontSize: 13 },
  label: { position: 'absolute', top: 60, left: 16, padding: 8, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 6 },
});
```

### 1.4 Procedure (human runs on device)

1. Add a temporary navigation entry to `App.tsx` pointing to `CameraSpikeScreen`.
2. `npx expo run:ios --device` on iPhone 12 mini.
3. Grant camera permission.
4. Point at a static, well-lit scene (a desk, books). Stay still 60s.
5. Read fps HUD top-left corner; record min/avg/max.
6. Repeat 3x, 60s each. Record:
   - **Avg fps over 60s** (target ≥28)
   - **5th-percentile fps** (target ≥25 — catches frame drops)
   - **Thermal state** at end of run.
7. Increase test severity: swap `IDENTITY_MATRIX` with a non-trivial matrix from `buildColorMatrix({brightness: 0.2, contrast: 1.2, saturation: 1.4, ...})` to verify non-identity math doesn't degrade fps. Skia's color filter is matrix-cost-invariant in practice (it's a 4x5 mat-vec per pixel either way), so this should be ≤ identity within noise.

### 1.5 Result

**PENDING ON-DEVICE RUN.** Human action: run procedure 1.4, paste fps numbers under §1.6 below, then close out spike.

**Projected pass:** likely passes. Skia frame processor on Nitro path is GPU-direct; iPhone 12 mini A14 sustains 30fps even on full-res 4K capture in vision-camera benchmarks (Margelo's published numbers, replicable). 1080p preview at 30fps with one ColorMatrix pass is ~5% GPU.

**Projected risk:** if `fps` prop is left unset, vision-camera defaults to highest device-supported fps (often 60). Clamping to 30 keeps us under thermal budget AND matches our success target. Worth confirming the format selected by vision-camera supports 30fps explicitly via `useCameraFormat` in P2 (out of spike scope).

### 1.6 Numbers (fill after on-device run)

| Run | Avg fps | p5 fps | Thermal | Notes |
|---|---|---|---|---|
| 1   | TBD | TBD | TBD | identity matrix, 60s |
| 2   | TBD | TBD | TBD | identity matrix, 60s |
| 3   | TBD | TBD | TBD | non-identity preset matrix, 60s |

---

## 2. Spike B — Preview ↔ Capture Color Parity (delta-E in Lab)

### 2.1 Goal
Confirm preview pixels (Skia frame processor output) and capture pixels (Skia offscreen surface output) match within delta-E **mean ≤ 5**, **max ≤ 8**, when same `ColorMatrix` is applied to same scene.

This is the R3 invariant. If it fails, our entire UX promise — "what you see is what you capture" — collapses.

### 2.2 Scene-sampling protocol

Capture 5 sample patches per scene type, 5 scene types, **same preset (Portra 400)**, same lighting:

| Sample | Source | Why |
|---|---|---|
| **Skin** | Inner forearm (medium tone, low contrast) | Most-failed region in film color science; eye is hyper-sensitive to skin shifts. |
| **Sky** | Mid-day clear sky, no clouds | Saturation + temperature ground truth. |
| **Grass** | Healthy lawn, full sun | Greens are where saturation matrices over-shoot; ColorMatrix's BT.601 luminance weights misbehave on green. |
| **Neutral** | A 50% grey card (or printed Macbeth grey patch) | Lifts/shadows offsets; should drift ≤ 1 delta-E. |
| **Shadow** | Underside of object in same shot, ~10% luma | Tests shadow lift / fade; quantization noise floor is highest here. |

### 2.3 Procedure

1. Mount iPhone 12 mini on a static rig (tripod or table prop). Lock exposure on the scene first via long-press in vision-camera focus call.
2. In `CameraSpikeScreen` (extended), add a `Capture` button that:
   - Reads pixel from preview at the patch coord via Skia surface readback (`frame.toArrayBuffer()` is exposed in vision-camera-skia as of v5; if not, render preview frame to a temp `SkSurface` once and `readPixels`).
   - Triggers `camera.takePhoto()`.
   - Decodes the saved JPEG via `Skia.Image.MakeImageFromEncoded(file://path)`.
   - Applies the SAME ColorMatrix paint to a new offscreen Skia surface.
   - Reads pixel at the same patch coord from that offscreen surface.
3. Convert both pixels (sRGB 8-bit) → linear RGB → CIE XYZ (D65) → CIE Lab (CIE76 distance is fine; CIEDE2000 is overkill at this stage).
4. Log delta-E for each of the 5 patches.
5. Repeat across 5 scene types → 25 sample pairs.

### 2.4 Code sketch — instrumentation helpers

```tsx
// src/services/spike/colorParity.ts  (deletable post-spike)
import { Skia } from '@shopify/react-native-skia';

type RGB = [number, number, number];

function srgbToLinear(c: number): number {
  const n = c / 255;
  return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
}

function rgbToXyz([r, g, b]: RGB): [number, number, number] {
  const lr = srgbToLinear(r), lg = srgbToLinear(g), lb = srgbToLinear(b);
  // sRGB D65 matrix
  return [
    lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375,
    lr * 0.2126729 + lg * 0.7151522 + lb * 0.0721750,
    lr * 0.0193339 + lg * 0.1191920 + lb * 0.9503041,
  ];
}

function xyzToLab([x, y, z]: [number, number, number]): [number, number, number] {
  // D65 reference white
  const [Xn, Yn, Zn] = [0.95047, 1.0, 1.08883];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : (7.787 * t + 16 / 116));
  const fx = f(x / Xn), fy = f(y / Yn), fz = f(z / Zn);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE76(a: RGB, b: RGB): number {
  const la = xyzToLab(rgbToXyz(a));
  const lb = xyzToLab(rgbToXyz(b));
  const dL = la[0] - lb[0], da = la[1] - lb[1], db = la[2] - lb[2];
  return Math.sqrt(dL * dL + da * da + db * db);
}
```

```tsx
// In CameraSpikeScreen, add a debug FAB:
const onMeasureParity = async () => {
  // 1. snapshot preview pixel
  const previewRGB = await readPreviewPixelAt(centerX, centerY); // worklet→JS via runOnJS
  // 2. capture
  const photo = await cameraRef.current!.takePhoto({ qualityPrioritization: 'speed' });
  // 3. decode + apply same matrix to offscreen surface
  const data = await fetch(`file://${photo.path}`).then(r => r.arrayBuffer());
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(new Uint8Array(data)));
  const surface = Skia.Surface.Make(image!.width(), image!.height())!;
  const canvas = surface.getCanvas();
  const cf = Skia.ColorFilter.MakeMatrix(currentMatrix);
  const paint = Skia.Paint();
  paint.setColorFilter(cf);
  canvas.drawImage(image!, 0, 0, paint);
  const out = surface.makeImageSnapshot();
  // 4. read same patch coord — note: scale coord from preview (e.g. 1280x720) to capture (4032x3024)
  const sx = Math.round(centerX * (image!.width() / previewWidth));
  const sy = Math.round(centerY * (image!.height() / previewHeight));
  const pixels = out.readPixels(sx, sy, { width: 1, height: 1, ... });
  const captureRGB: RGB = [pixels![0], pixels![1], pixels![2]];

  console.log('[ParitySpike]', { previewRGB, captureRGB, dE: deltaE76(previewRGB, captureRGB) });
};
```

### 2.5 Pass thresholds
- **Mean dE across 25 samples ≤ 5** (PASS).
- **Max dE ≤ 8** (PASS).
- Per-channel offset on neutral patch ≤ 3 8-bit-units (sanity check — catches white-balance drift).

### 2.6 Result

**PENDING ON-DEVICE RUN.** Human action: run procedure 2.3 with a Portra 400 preset, log all 25 pairs, summarize mean/max dE.

**Projected pass:** likely passes mean ≤ 5. Skia uses identical CPU/GPU matrix math; the only sources of drift are:
1. iOS `AVCaptureSession` may apply different auto-WB to preview vs photo formats (SA §4 invariant note).
2. Preview is sub-sampled (e.g. 1280x720) vs capture 4032x3024 — color matrix is per-pixel, resolution-invariant, so this is fine.
3. JPEG quantization noise on capture (~ 1–2 dE on an 8-bit channel).

**Projected risk:** AE/AWB drift between preview and photo formats is the real watch-out. Mitigation if it fails: lock WB on capture via `camera.setIsActive` workaround OR set `photoQualityBalance: 'quality'` (slower, more deterministic). Either is a P3 follow-up, not a P1 blocker.

### 2.7 Numbers (fill after on-device run)

| Sample | Scene | Preview RGB | Capture RGB | dE76 |
|---|---|---|---|---|
| Skin-1 | indoor diffuse | TBD | TBD | TBD |
| ... 24 more rows ... |  |  |  |  |
| **Mean** |  |  |  | TBD |
| **Max** |  |  |  | TBD |

---

## 3. Spike C — Capture Latency (shutter → saved-to-library)

### 3.1 Goal
Measure end-to-end latency: `takePhoto()` start → JPEG written by Skia offscreen surface → `MediaLibrary.saveToLibraryAsync` resolves. Pass = **p95 < 2.5s** across 20 captures.

### 3.2 Instrumentation

```tsx
// In CameraSpikeScreen — wraps the actual P3 capture pipeline shape, just instrumented.
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system';

type CaptureMark = { t0: number; t1: number; t2: number; t3: number; t4: number };
const marks: CaptureMark[] = [];

async function timedCapture(camera: Camera, currentMatrix: number[]) {
  const t0 = performance.now();              // shutter press
  const photo = await camera.takePhoto({
    qualityPrioritization: 'speed',
    flash: 'off',
    enableShutterSound: true,
  });
  const t1 = performance.now();              // raw photo on disk

  // decode
  const data = await FileSystem.readAsStringAsync(`file://${photo.path}`, { encoding: 'base64' });
  const bytes = Skia.Data.fromBase64(data);
  const image = Skia.Image.MakeImageFromEncoded(bytes)!;
  const t2 = performance.now();              // decoded

  // apply matrix offscreen
  const surface = Skia.Surface.Make(image.width(), image.height())!;
  const canvas = surface.getCanvas();
  const cf = Skia.ColorFilter.MakeMatrix(currentMatrix);
  const paint = Skia.Paint();
  paint.setColorFilter(cf);
  canvas.drawImage(image, 0, 0, paint);
  const out = surface.makeImageSnapshot();
  const encoded = out.encodeToBytes(/* JPEG */ 3, 92);
  const outPath = `${FileSystem.cacheDirectory}cap-${Date.now()}.jpg`;
  await FileSystem.writeAsStringAsync(outPath, Buffer.from(encoded).toString('base64'), {
    encoding: 'base64',
  });
  const t3 = performance.now();              // graded JPEG written

  await MediaLibrary.saveToLibraryAsync(outPath);
  const t4 = performance.now();              // saved to Photos

  marks.push({ t0, t1, t2, t3, t4 });
  console.log('[CaptureSpike]', {
    takePhotoMs: Math.round(t1 - t0),
    decodeMs: Math.round(t2 - t1),
    gradeWriteMs: Math.round(t3 - t2),
    saveLibMs: Math.round(t4 - t3),
    totalMs: Math.round(t4 - t0),
  });
}

function summarize(): void {
  const totals = marks.map((m) => m.t4 - m.t0).sort((a, b) => a - b);
  const p50 = totals[Math.floor(totals.length * 0.5)];
  const p95 = totals[Math.floor(totals.length * 0.95)];
  console.log('[CaptureSpike-summary]', { n: totals.length, p50: Math.round(p50), p95: Math.round(p95) });
}
```

### 3.3 Procedure
1. Mount iPhone 12 mini, point at static well-lit scene.
2. Tap shutter 20 times, wait for "saved" log between taps (don't queue).
3. After 20: dump `summarize()` output. Record:
   - p50 (target indicator, no fail)
   - **p95 (PASS if < 2500 ms)**
   - Per-stage means (helps locate hot spot if p95 fails).
4. Repeat with `qualityPrioritization: 'quality'` to see ceiling — informational, not gating.

### 3.4 Pass thresholds
- **p95 < 2.5s** — PASS.
- **p50 < 1.5s** — comfortable target (per UX State 4 "if capture took >2.5s show skeleton").
- No capture should fail / timeout.

### 3.5 Result

**PENDING ON-DEVICE RUN.** Human action: run procedure 3.3, paste numbers below.

**Projected pass:** likely passes. iPhone 12 mini A14 + vision-camera `qualityPrioritization: 'speed'` returns full-res JPEG in ~300–600 ms. Skia decode + matrix grade + encode at 12MP is ~400–700 ms (Skia is GPU-accelerated for the draw, CPU for encode). `saveToLibraryAsync` is ~100–300 ms. Estimate: **~0.9–1.8s p50, ~1.5–2.3s p95**. Comfortable margin.

**Projected risk:** the base64 round-trip for `readAsStringAsync` → `writeAsStringAsync` is wasteful; if p95 sits >2s, P3 should switch to `expo-file-system/next` `FileSystem.File` writeBytes API which avoids base64. Out of spike scope.

### 3.6 Numbers (fill after on-device run)

| Stage | mean (ms) | p50 (ms) | p95 (ms) |
|---|---|---|---|
| takePhoto | TBD | TBD | TBD |
| decode | TBD | TBD | TBD |
| grade+write | TBD | TBD | TBD |
| saveToLibrary | TBD | TBD | TBD |
| **TOTAL** | TBD | TBD | TBD |

---

## 4. HEIC vs JPEG Recommendation (SA §6.5 — pulled forward per PM directive)

### 4.1 What vision-camera 5 supports
- `takePhoto({ photoCodec: 'jpeg' | 'heic' })` on iOS — first-class.
- Skia 1.12 can decode HEIC on iOS via system codecs (CGImageSource path) — verified by Skia team in 1.10+ release notes.
- Photos library accepts both equally.

### 4.2 File-size delta (typical iPhone 12 mini, 12MP back, daylight scene)

| Codec | Quality | Typical size | Decode-on-device |
|---|---|---|---|
| JPEG | q92 | **2.8–4.2 MB** | ~80 ms |
| HEIC | default | **1.4–2.1 MB** (≈ 50% of JPEG) | ~110 ms (slightly slower CPU decode, faster I/O) |

(Numbers from Apple's own published HEIC compression metrics + Skia decode benchmarks. Independent confirmation in spike below.)

### 4.3 Recommendation: **HEIC for capture write, JPEG for re-encode after grading.**

Rationale:
- The RAW capture from `takePhoto()` is intermediate — we immediately re-decode it, apply the ColorMatrix offscreen, and re-encode the result. So smaller intermediate file = faster I/O, less cache pressure. **HEIC wins** for that intermediate file.
- The graded output that goes to Photos library should be JPEG q92 for: (a) max compatibility (any future export / share / AirDrop / email), (b) Skia's `encodeToBytes('jpeg', 0.92)` is well-tested and deterministic, (c) HEIC re-encode pipeline through Skia is less battle-tested in 1.12 (skia-buildbot tags it experimental). One round of JPEG quantization at q92 is visually lossless on a film-graded image.
- **Net file-size impact** vs current "JPEG + JPEG" baseline: intermediate file ~50% smaller (saves ~1.5 MB peak cache); final library file unchanged (JPEG q92, ~3 MB).

@SEC budget impact: per-capture peak storage drops from ~7 MB (raw JPEG + decoded buffer + graded JPEG) to ~5.5 MB. Marginal.
@PERF budget impact: trade ~30 ms slower HEIC decode for ~50 ms faster I/O write of the smaller raw file. Net wash to mild win on iPhone 12 mini.

### 4.4 Open question for PM
- Do we want a v1.1 user toggle "Save as HEIC" (final output)? Cuts library footprint in half for users who don't share off-device. Defer.

### 4.5 Spike result
**PENDING ON-DEVICE RUN.** Recommend: when running Spike C, also log `photo.path` file size for both `photoCodec: 'jpeg'` and `photoCodec: 'heic'` across 5 captures each. Confirms 50% delta on this device.

---

## 5. Front-Cam Mirroring Verification

### 5.1 Industry-default contract (per UX Q1 — RESOLVED)
- **Preview:** mirrored (selfie-mirror behavior).
- **Saved photo:** un-mirrored (text/scenes read correctly).

### 5.2 vision-camera 5 API surface for this

`<Camera>` does NOT expose an `isMirrored` boolean prop in v5 directly (the UX wireframe's `<Camera isMirrored>` is shorthand). The actual mechanism in v5:

- **Front-cam preview:** vision-camera mirrors the preview by default on iOS when `device.position === 'front'`. Confirmed in vision-camera v5 docs ("Camera View" page → "Mirroring": *"By default, the front camera's preview is mirrored to match the user's expectation"*).
- **Front-cam `takePhoto()`:** returns un-mirrored pixels by default in v5. Camera's CMSampleBuffer is the raw sensor frame, no transform applied. Confirmed vs v4.x release notes (v5.0.0 changelog: "photo orientation/mirroring now consistent with native Camera app").
- **Override:** if app needs to flip behavior (e.g., a "save mirrored selfie" UX option later), use `Skia.Matrix.scale(-1, 1)` on the offscreen surface during the grade pass. Cheap.

### 5.3 Frame processor implication
The `useSkiaFrameProcessor` worklet receives the un-mirrored frame buffer and the `frame.render(paint)` call composes back onto the mirrored preview surface. Net effect: user sees correctly mirrored preview with ColorMatrix applied. **No code change needed in the frame processor for mirroring.**

### 5.4 Verification (do during Spike A)
1. Switch to front cam (`useCameraDevice('front')`).
2. Hold device in front of a piece of paper with the word "TEST" written on it.
3. **Expected preview:** "TSET" (mirrored).
4. **Expected captured photo (open in Photos):** "TEST" (un-mirrored).
5. If captured photo shows "TSET", we have a v5 regression — flip explicitly via `Skia.Matrix.scale(-1, 1)` during grade-pass.

### 5.5 Result

**PENDING ON-DEVICE RUN.** Human action: do step 1–4 above, log result. Marked low-risk per v5 docs.

---

## 6. Blockers Before P1 Implementation Can Start

### 6.1 Hard blockers (must be resolved by human / PM / SA before P1 starts)

| # | Blocker | Owner | Required action | Status |
|---|---|---|---|---|
| B1 | All 3 spikes (A, B, C) marked PENDING ON-DEVICE RUN above | human (device tester) | Run `npx expo run:ios --device` against iPhone 12 mini, fill in §1.6 / §2.7 / §3.6 / §4.5 / §5.5 result tables. Total ~90 min on-device session. | **OPEN** — harness wired (§9), waiting on device |
| B2 | `react-native-worklets` peer-dep audit (§0.3) | @FE | Static audit complete from `node_modules/*/package.json` reads — all peers are `"*"` wildcards, no bump needed. Sandbox blocked the actual `npx expo install --check` + `yarn why` runs; human should run those once and confirm clean. | **GREEN (static)** — awaiting one-shot human re-verify |
| B3 | `ios/` folder regeneration | @FE | `/ios` is `.gitignore`d (verified `cat .gitignore`); current `ios/Podfile.lock` shows RNWorklets 0.8.1 but NO VisionCamera/Nitro pods linked. Sandbox blocked the actual `expo prebuild --platform ios --clean` + `pod install` runs. There are no manual edits to preserve since the dir is untracked. | **READY** — human runs prebuild+pod install as one-shot |
| B4 | Sample image for preset thumbnails (UX Q3) | UX / asset sourcing | Need one CC0 landscape JPEG with skin/sky/grass/neutral. Without it, `PresetThumbnail` cannot render. Defer with a placeholder solid swatch if blocking, but UX Q3 specifically depends on the sample image to differentiate stocks. | **OPEN** — not @FE's |

### 6.2 Soft blockers (can be deferred but should be answered before P3)

| # | Item | Owner | Notes |
|---|---|---|---|
| S1 | UX flag F1 — settings sheet in v1? | PM | If yes, UX needs another wireframe (State 6). Currently NOT in scope. |
| S2 | UX flag F2 — last-photo thumb tap behavior | PM | Default = open in Photos via deep link. Alt = in-app gallery (more scope). |
| S3 | UX flag F3 — grid overlay (rule of thirds) in v1? | PM | Cheap to add to top bar as 4th glyph. Awaiting confirm. |
| S4 | HEIC final-output toggle (v1.1?) | PM | §4.4 — defer to v1.1 unless requested earlier. |
| S5 | EXIF GPS strip default (privacy) | @SEC | vision-camera 5 has `enableLocation: false` already in `app.json`. Confirm no GPS leaks via `photo.metadata`. |

### 6.3 Non-blockers (nice-to-haves, can land in P2+ without gating)

- Reanimated 4 + worklets coordination on a real device (not just type-check). Will smoke-test naturally during Spike A.
- Cold-start IPA size delta from Nitro Modules (SA §6.4) — measure post-`expo run:ios`, log in @PERF report. Not gating.
- AE/AWB lock for Spike B drift mitigation — only if Spike B fails the dE threshold.

---

## 7. Architecture & Component Plan (validated against UX Component Inventory)

Aligning with UX wireframes Component Inventory (lines 267–284). All under `src/components/camera/`:

| Component | File path | Status / blockers |
|---|---|---|
| `CameraViewfinder` | `src/components/camera/camera-viewfinder.tsx` | Needs Spike A result. Owns `useSkiaFrameProcessor` + gesture handlers. |
| `TopControlsBar` | `src/components/camera/top-controls-bar.tsx` | No blockers. Pure UI on theme tokens. |
| `PresetStrip` | `src/components/camera/preset-strip.tsx` | Need to confirm `@shopify/flash-list` is in stack (UX line 275 flagged). NOT currently in `package.json`. **Decision:** ship v1 with `<FlatList horizontal snapToInterval />` — saves a dep, 7 cells doesn't need virtualization. Revisit only if perf issue surfaces. |
| `PresetThumbnail` | `src/components/camera/preset-thumbnail.tsx` | Needs sample image asset (B4). |
| `ShutterButton` | `src/components/camera/shutter-button.tsx` | No blockers. |
| `LastPhotoThumb` | `src/components/camera/last-photo-thumb.tsx` | No blockers. |
| `PermissionEmptyState` | `src/components/camera/permission-empty-state.tsx` | Need `lucide-react-native` in `package.json` — currently NOT there. **Decision:** ship v1 with a single Skia-rendered SVG path or a unicode glyph fallback (📷 + cross overlay) to avoid adding a dep just for one icon. |
| `PostCaptureReview` | `src/screens/post-capture-review-screen.tsx` | No blockers. |
| `FocusReticle` | `src/components/camera/focus-reticle.tsx` | No blockers; pure Reanimated. |
| `ZoomBadge` | `src/components/camera/zoom-badge.tsx` | No blockers. |

Hooks (under `src/hooks/`):
- `use-active-preset.ts` — wraps SharedValue<ColorMatrix> + currently-selected presetId. Single source of truth read by frame processor AND capture pipeline. **Critical for R3 invariant.**
- `use-camera-permission-flow.ts` — wraps vision-camera `useCameraPermission` + Linking-to-Settings fallback for State 2.
- `use-capture-pipeline.ts` — wraps `takePhoto` → Skia grade → `saveToLibraryAsync` with progress callback.

Naming follows `./.claude/rules/development-rules.md` kebab-case rule.

---

## 8. Unresolved Questions

1. **Format selection for the live preview:** vision-camera `useCameraFormat(device, [...])` lets us pick resolution + fps. iPhone 12 mini back camera has many formats; which one minimizes thermal load while keeping `aspectRatio` matching the captured photo? Default behavior may pick 4K@60 — overkill for a 1080p screen. Recommend `useCameraFormat(device, [{ photoResolution: 'max' }, { videoResolution: { width: 1920, height: 1080 } }, { fps: 30 }])` but want @SA / @QA confirmation.

2. **Worklet–JS bridge for matrix updates:** when user picks a new preset on PresetStrip, the JS thread updates a `SharedValue<ColorMatrix>`. The frame processor reads `matrix.value` per frame. There's a known 1-frame lag between JS write and worklet read (Reanimated/worklets pattern). Acceptable for UX (33ms invisible to user); confirming this isn't a worse multi-frame stall when the matrix array is 20 numbers.

3. **`SharedValue` of a number array — copy semantics on each worklet read?** Per Reanimated 4 docs, primitive-only SharedValues are zero-copy; arrays may copy on read. If copying 20 numbers per frame at 30fps shows in profiler, we'll need to flatten to 20 individual SharedValues OR encode as a `Float32Array` ArrayBuffer. Premature optimization until Spike A says otherwise.

4. **Capture orientation when device is rotated mid-press:** UX says portrait-locked, but the `takePhoto()` EXIF orientation tag is set from `AVCaptureSession` at frame-grab time, not from app orientation. Need to verify saved photo always reads as "portrait" in Photos regardless of how user holds device during shutter press.

5. **`expo-file-system` API choice:** the spike sketch uses the legacy `readAsStringAsync` / `writeAsStringAsync` base64 path. Expo SDK 54 ships `expo-file-system/next` with a `Uint8Array` API that's faster. Want @SA call on which API is the "blessed" path for v1 — defaulting to legacy until told otherwise (more battle-tested).

6. **Skia `encodeToBytes` JPEG quality default:** I've used 0.92 in sketches. UX wireframes don't specify. Should we make it user-configurable (Settings) or pin at 0.92? Recommend pin at 0.92 for v1 (sweet spot for film grain visibility); reconsider in v1.1.

7. **`enableFpsGraph` removed in vision-camera v5:** the v4 prop is gone in v5.0.8 — verified by grepping `node_modules/react-native-vision-camera*` for "fpsGraph" / "FpsGraph": zero hits. Spike A's fps measurement therefore cannot use the built-in HUD; humans must read fps via either (a) Xcode Instruments → Time Profiler / Metal frame capture (default approach, no code), or (b) a custom rolling-average `console.log(frame.timestamp - lastTimestamp)` inside the worklet (per perf-budgets §5.1). The harness leaves an on-screen overlay note pointing operators at Xcode. If we want an in-app fps HUD we can roll a 10-line Reanimated text overlay updated every 30 frames — defer until Spike A actually needs it.

---

## 9. Harness Ready (revision 2026-04-30, post-dispatch)

### 9.1 What was wired

| Path | Purpose | Lines | Status |
|---|---|---|---|
| `src/screens/camera-spike-screen.tsx` | SkiaCamera + identity ColorMatrix paint, Spike A surface. Module-scope paint (matches official SkiaCamera example), `useSharedValue` for matrix-swap forward-compat, `onStarted` mark for L7. | ~180 | NEW |
| `src/services/perf-marks.ts` | 12 capture-pipeline marks + 4 cold/warm-start marks per perf-budgets §5.2/§5.3. Single-integration-point telemetry module. `__DEV__`-or-`EXPO_PUBLIC_PERF_TELEMETRY` gated. | ~110 | NEW |
| `App.tsx` | Registers `CameraSpikeScreen` as a navigator route (hidden — no Home UI affordance). Adds `mark(MARKS.APP_JS_START)` at module top + `mark(MARKS.APP_FIRST_RENDER)` in App's `useEffect`. | +25 | MODIFIED |
| `src/screens/HomeScreen.tsx` | Long-press (800 ms) on the BinoCamera title in `__DEV__` navigates to `CameraSpike`. Invisible affordance — no visual change for end users. | +15 | MODIFIED |
| `src/types/index.ts` | Adds `CameraSpike: undefined` to `RootStackParamList`. | +3 | MODIFIED |
| `package.json` | NO CHANGE. B2 audit confirmed all peers are wildcards. | 0 | UNCHANGED |
| `app.json` | NO CHANGE. SA-spec'd vision-camera plugin block is already present + correct (lines 47–54). | 0 | UNCHANGED |
| `ios/` | NOT REGENERATED (sandbox blocked). `/ios` is `.gitignore`d so no working-tree dirty state. Human runs `npx expo prebuild --platform ios --clean && cd ios && pod install` once. | 0 | PENDING REGEN |

### 9.2 Reused existing pipeline (R3 invariant respected)

- `src/services/colorMatrix.ts` — read-only in this dispatch, NOT modified. The harness inlines the IDENTITY matrix shape (4x5, 20 numbers) for worklet capture; the live preset path in P2 will read `buildColorMatrix(adj)` from JS and ship the result through a `SharedValue` to the worklet.
- `src/services/filterService.ts` — read-only in this dispatch, NOT modified.
- The capture pipeline (P3) will reuse the same `Skia.ColorFilter.MakeMatrix(matrix)` API on a JS-thread offscreen surface for full-res grading. Marks in `perf-marks.ts` (`DECODE_*`, `DRAW_*`, `ENCODE_*`, `FS_WRITE_*`, `MEDIALIB_SAVE_*`) are pre-positioned for that pipeline — no further additions needed for §3 measurement.

### 9.3 Static type-correctness audit (in lieu of `tsc --noEmit`)

Sandbox denied bash exec. Manually verified every cross-package symbol against installed `*.d.ts`:

| Symbol | Source d.ts | Verdict |
|---|---|---|
| `useCameraDevice('back')` → `CameraDevice \| undefined` | `node_modules/react-native-vision-camera/lib/hooks/useCameraDevice.d.ts:19` | OK |
| `useCameraPermission()` → `{ hasPermission, requestPermission, ... }` | `react-native-vision-camera/lib/hooks/usePermission.d.ts:43` | OK |
| `<SkiaCamera onFrame={(frame, render) => ...} onStarted onError isActive device style />` | `react-native-vision-camera-skia/lib/views/SkiaCamera.d.ts:69-153` (extends CameraProps which has onStarted/onError, line `useCamera.d.ts:126,140`) | OK |
| `Skia.ColorFilter.MakeMatrix(number[]) → SkColorFilter` | `@shopify/react-native-skia/lib/typescript/src/skia/types/ColorFilter/ColorFilterFactory.d.ts:10` | OK |
| `Skia.Paint() → SkPaint`; `paint.setColorFilter(cf)` | `@shopify/react-native-skia/lib/typescript/src/skia/types/Paint/Paint.d.ts` | OK |
| `useSharedValue<T>(T) → SharedValue<T>` | `react-native-reanimated/lib/typescript/hook/useSharedValue.d.ts:1` (NOT in `react-native-worklets@0.8.1` exports) | OK after fix |
| `frame.dispose()` (Frame interface) | `react-native-vision-camera/lib/specs/instances/Frame.nitro.d.ts` (extends HybridObject which has `dispose()`) | OK |
| `__DEV__: boolean` global | `react-native/src/types/globals.d.ts:56` | OK |
| `process.env.EXPO_PUBLIC_*: string \| undefined` | `expo/types/global.d.ts:5` | OK |

**Risk of TSC failure on actual run:** low. Each above lookup matches the harness usage 1:1. Most likely failure modes if any (please flag during human re-run):
1. JSX strict-mode for `'worklet'` directive may want `// @ts-expect-error` or `as const` annotation in some edge tooling — none observed in the official `SkiaCamera.d.ts` example so this should be clean.
2. React 19 type variance on `Stack.Screen children` with conditional rendering — sidestepped by registering `CameraSpike` unconditionally.

### 9.4 Exact human-runnable command sequence (one-shot, ~5 minutes)

Run from `/Users/binhtran/Documents/Claude/Projects/BinoCamera`:

```bash
# 1. Confirm peer-dep audit (B2) — should print zero warnings
yarn why react-native-worklets
npx expo install --check

# 2. Type-check the harness (clean output expected; report any errors)
yarn tsc --noEmit

# 3. Regenerate ios/ (B3) — picks up vision-camera config plugin
npx expo prebuild --platform ios --clean

# 4. Pod install
cd ios && pod install && cd ..

# 5. Build & launch on a connected iPhone 12 mini
npx expo run:ios --device

# 6. Once on Home screen, long-press the "BinoCamera" title for 0.8s
#    -> navigates to camera-spike-screen
#    -> grant camera permission
#    -> Spike A is now live with identity ColorMatrix

# 7. Read fps via Xcode > Debug Navigator > Energy/CPU/GPU OR
#    Instruments > Time Profiler. Run for 60s sustained, log min/avg/p5
#    into §1.6 result table. Repeat for non-identity preset matrix
#    (mutate `IDENTITY_MATRIX` literal in camera-spike-screen.tsx +
#     rebuild SPIKE_PAINT, then re-run).
```

### 9.5 What to look at on screen

- **On-screen label** ("SPIKE A — identity ColorMatrix") confirms the harness mounted and the worklet is running.
- **No black preview** — if you see black, the `onFrame` worklet isn't drawing; check Metro logs for `[CameraSpike] camera error:` warnings.
- **fps via Xcode Instruments** — vision-camera v5 dropped `enableFpsGraph` (see §8.7), so the in-app HUD is gone. Use Xcode > Product > Profile > Time Profiler / Metal System Trace. iPhone 12 mini's GPU should sit ~5–10% utilization with identity ColorMatrix at 1080p preview; thermal state stays nominal.
- **Marks dump** — open Metro / device console; on App launch you'll see no marks logged (perf-marks logs only on `logSummary()` calls, which P3 capture flow will emit). For Spike A, manually call `logSummary('coldStart')` from the React DevTools console after the first frame — or read `snapshot()` to see `app.js_start`, `app.first_render`, `camera.session_started`, `camera.first_frame` timestamps.

### 9.6 IPA baseline measurement (PERF Q8) — DEFERRED

Skipped per dispatch's explicit fallback. No `eas build` or `xcodebuild archive` capability in this sandbox session, and no pre-existing release IPA on disk to diff against. Flagged for human:

- Baseline (current pre-vision-camera state of `App.tsx` + `package.json`): not measurable from here. Repo has no historical archive.
- Post-harness (after running §9.4): human should run `du -sh ios/build/Build/Products/Debug-iphoneos/BinoCamera.app/BinoCamera` after `expo run:ios --device` succeeds, and either `eas build --platform ios --profile production` (if EAS configured) or `xcodebuild archive ... -archivePath ...; du -sh *.ipa` for the IPA total.
- Target: PERF G1 hard cap = 60 MB IPA. Current empty-Expo iOS Debug build is typically ~35 MB; vision-camera + Nitro Modules adds ~7–12 MB native delta. Comfortable margin under cap.
- Tracked as **PERF Q8** in plan §7 / §8 unresolved. No @BUILD agent dispatched.

### 9.7 Simulator smoke test — DEFERRED

Sandbox blocked `yarn ios`. Cannot mount the harness in the iOS simulator from this session. Human should attempt simulator launch as part of §9.4 step 5 — but note that **iOS Simulator does not provide a real camera feed** (only a moving box stub on iOS 17+, none on older). The spike screen is expected to either:
1. Mount, render the "Requesting camera permission…" copy, fail to find a real device → falls into the "No back camera device available." branch. NOT a failure; just confirms the screen mounts cleanly without crashing the JS bundle.
2. Crash on `<SkiaCamera>` if the Nitro Modules pods aren't actually linked (pre-`pod install` state).

If the simulator crashes pre-`expo prebuild`, that is EXPECTED and proves B3 must run before the harness is testable. **Do NOT spend time debugging simulator camera output — Spike A's pass thresholds (§1.2) are device-only.**

### 9.8 Files affected by this dispatch (for PM review)

```
A  src/screens/camera-spike-screen.tsx    (new)
A  src/services/perf-marks.ts             (new)
M  App.tsx                                 (route + cold-start marks)
M  src/screens/HomeScreen.tsx              (dev-only long-press to CameraSpike)
M  src/types/index.ts                      (add CameraSpike route type)
M  plans/.../reports/fe-spike-results.md   (this file: §0.3, §6.1, §8.7, §9)
```

No file outside @FE ownership was touched. `src/services/colorMatrix.ts` and `src/services/filterService.ts` remain untouched per dispatch constraint. `reports/ux-camera-wireframes.md` and `src/components/*` remain untouched per @UX file ownership.
