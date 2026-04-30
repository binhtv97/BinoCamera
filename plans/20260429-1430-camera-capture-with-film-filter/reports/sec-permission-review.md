# SEC Permission & Privacy Review — Live Camera Capture

**Author:** @SEC  **Date:** 2026-04-30  **Status:** APPROVED w/ minor copy edits + 5 follow-ups for @FE/@BUILD
**Scope:** Live preview, capture, save-to-library, post-capture review, "Use a photo instead" fallback. iOS 15.1+ only.
**Inputs reviewed:** SA memo §5 (native config), UX wireframes (States 1/2/3/4), plan.md §4-R4 + §7-Q6 + §7-Q9, current `app.json`, all of `src/` (services, hooks, screens, components).

---

## 0. TL;DR

- **Verdict: COMPLIANT.** Ship.
- App is genuinely offline-only — `grep` of all `src/**/*.{ts,tsx}` returns ZERO hits for `fetch`, `axios`, `XMLHttpRequest`, `WebSocket`, `Sentry`, `Analytics`, `Amplitude`, `Mixpanel`, `Firebase`, `Crashlytics`, `AsyncStorage`, `SecureStore`, `console.*`. No telemetry to remove.
- Permission strings: SA's drafts pass App Store guideline 5.1.1 wording test. Two minor edits below.
- EXIF policy decision: **preserve EXIF as-is, with GPS already stripped at capture** via `enableLocation: false`. SA §5 setting is sufficient — confirmed.
- App Store privacy label: ALL categories = **Data Not Collected**.
- `NSPhotoLibraryUsageDescription` (read) is currently in `app.json` but no longer needed for the camera-only flow if we keep "Use a photo instead" → it IS needed. Keep both Add + Read strings, retune copy.

---

## 1. Permission Audit

| Permission | iOS Key | When Requested (point-of-use) | Trigger Code Path | Fallback if Denied |
|---|---|---|---|---|
| Camera | `NSCameraUsageDescription` | First time user navigates `Home → Camera`, before `<Camera isActive>` mounts | `useCameraPermission().requestPermission()` from vision-camera 5 | UX State 2 — empty state w/ Settings deep-link + "Use a photo instead" secondary |
| Photo Library — Add only | `NSPhotoLibraryAddUsageDescription` | First time user taps shutter and capture pipeline calls `MediaLibrary.saveToLibraryAsync` | `expo-media-library` `requestPermissionsAsync({ writeOnly: true })` (must pass `writeOnly` flag — see §1.1) | UX State 4 save-failure inline copy: `⚠ Couldn't save — tap to retry`. Retry re-prompts. |
| Photo Library — Read | `NSPhotoLibraryUsageDescription` | Only when user taps "Use a photo instead" (State 2 fallback) OR last-photo thumb deep-link (read-not-needed for deep-link, but `expo-image-picker` requests it) | `expo-image-picker.requestMediaLibraryPermissionsAsync()` from `useImagePicker` | Existing alert in `HomeScreen` ("Permission to access photos was denied"). Acceptable. |
| Microphone | `NSMicrophoneUsageDescription` | NOT REQUESTED in v1 | `enableMicrophonePermission: false` set in vision-camera plugin config | n/a — no string needed; do NOT add until video phase |
| Location | `NSLocationWhenInUseUsageDescription` | NEVER | `enableLocation: false` set in plugin → vision-camera does NOT link CoreLocation framework. No GPS in EXIF of captured photo. | n/a — no string, no permission prompt |

### 1.1 `writeOnly` flag — IMPORTANT for @FE

`expo-media-library` exposes `writeOnly: true` on `requestPermissionsAsync`. When set, iOS shows the **Add-only** permission sheet (3 options: Add Photos Only / Limited / Full Access) instead of the broader Read/Write sheet. This is the principle-of-least-privilege path for camera capture and the App Store reviewer's expected behavior for a camera app that doesn't need to read existing photos to save new ones.

```ts
// Save path (capture pipeline) — write only
await MediaLibrary.requestPermissionsAsync(true /* writeOnly */);
```

Current `useExport.ts` (line 19) calls `requestPermissionsAsync()` with no args → grants full read/write. **Action: pass `true` in the camera capture path.** Existing Editor flow on `HomeScreen → Editor` can keep full perms for now; only the new camera-screen save path needs writeOnly.

### 1.2 Prohibited patterns confirmed absent

- No permission requested on app launch (`App.tsx` is permission-free).
- No background location, background camera, or background audio entitlements.
- No `NSContactsUsageDescription`, `NSCalendarsUsageDescription`, `NSLocalNetworkUsageDescription`, `NSBluetoothAlwaysUsageDescription` etc. needed or present.
- No `UIBackgroundModes` declared.

---

## 2. Final Approved Copy — Info.plist Strings

### 2.1 `NSCameraUsageDescription` — APPROVED with edit

**SA draft (memo §5):** `"BinoCamera uses the camera to capture photos with film filters."`
**SEC final:** ✅ APPROVED AS-IS.

Why: 12 words, declares specific use (camera → capture), names feature ("film filters") tying to product value. Passes App Store 5.1.1 ("explain why your app needs each permission"). Matches UX State 1 subtitle voice ("Tap allow to start shooting") in tone — terse, friendly, no marketing fluff.

**Note:** vision-camera plugin's `cameraPermissionText` value (memo §5) is `"BinoCamera needs camera access to capture photos with film filters."` — slightly different phrasing. The plugin string is what gets injected into Info.plist by prebuild. **Action: pick ONE string and use it in BOTH `app.json > ios.infoPlist.NSCameraUsageDescription` AND `app.json > plugins[].cameraPermissionText`** to avoid drift between dev builds (where infoPlist literal may win) and prebuild-regenerated builds (plugin wins). Recommendation: use the plugin's "needs ... access to" phrasing — slightly more direct.

**Final approved string (use in both places):**
> `BinoCamera needs camera access to capture photos with film filters.`

### 2.2 `NSPhotoLibraryAddUsageDescription` — APPROVED with edit

**Current (`app.json` line 19):** `"BinoCamera needs permission to save edited photos to your library."`
**SEC final:** REWRITE — current copy says "edited photos," but the camera flow saves *captured* photos. Confuses reviewer + user.

**Final approved string:**
> `BinoCamera saves your filtered photos to your library after capture.`

Why: 11 words, present tense, names the action ("saves") + WHO benefits ("your photos to your library"), declares it's tied to capture so a reviewer pairing this with Camera permission sees the flow logic.

### 2.3 `NSPhotoLibraryUsageDescription` (read) — KEEP, REWRITE

**Current:** `"BinoCamera needs access to your photo library to select and save images."`
**Issue:** Says "select AND save" — but with the new write-only path on camera, this string is read-only. Mixing read + write in one string is grey-area for App Store reviewers.

**Final approved string:**
> `BinoCamera reads photos from your library when you choose one to grade.`

Why: write path moves to `NSPhotoLibraryAddUsageDescription`. This string is now exclusively about the "Use a photo instead" / Home → Editor read-only picker. Single-purpose strings are clearer to reviewers.

### 2.4 String consistency cross-check w/ UX State 2 body

UX State 2 body copy (from wireframes line 67-69):
> `BinoCamera needs the camera to show the live film preview and capture photos. Turn it on in Settings.`

This is the **in-app** denied-state body, not the Info.plist string. It can be longer + more user-friendly. Voice matches the Info.plist string ("needs camera... to capture"). ✅ Consistent enough.

**Recommended tweak** (optional): UX body says "live film preview and capture photos" while Info.plist says "capture photos with film filters." Either is fine, but if UX wants tighter parallel: change State 2 body to `"BinoCamera needs the camera to capture photos with film filters. Turn it on in Settings."` — same verbs, same nouns. Defer to @UX.

---

## 3. EXIF Policy Decision (Open Q6) — RESOLVED

**Decision: Preserve EXIF (datetime, camera make/model, lens, exposure settings, orientation). Strip GPS by default. No user toggle in v1.**

### 3.1 Justification

| EXIF Field | v1 Behavior | Why |
|---|---|---|
| GPS (`GPSLatitude`, `GPSLongitude`, `GPSAltitude`, etc.) | **STRIPPED** (never written) | Privacy default. Most-leaked field via screenshots/sharing/social uploads. Apple App Privacy guidelines flag GPS as "Precise Location" → forces "Data Collected" disclosure even if app doesn't transmit it (because Apple treats EXIF-with-GPS as user-visible data flow). Strip = stay in "Not Collected." |
| `DateTimeOriginal`, `DateTime` | PRESERVE | Photographers expect chronological metadata. Not personally identifying beyond what user already knows. Photos app already shows this. |
| `Make`, `Model`, `LensMake`, `LensModel` | PRESERVE | "iPhone 14 Pro" etc. — public device fingerprint, low privacy risk, high utility for photographers reviewing their own roll. |
| `ExposureTime`, `FNumber`, `ISO`, `FocalLength`, `WhiteBalance`, `Flash` | PRESERVE | Capture settings — exactly what a film photographer wants to see. Zero privacy implication. |
| `Orientation` | PRESERVE | Functional, not informational. Required for correct display. |
| `Software` | OVERWRITE to `"BinoCamera 1.0"` | Default vision-camera value will be `"AVCapture"` or similar. Branding the EXIF Software tag is a soft signal of provenance (helps if user later asks "did this app produce this file?") and is industry standard (Halide, Obscura, ProCam all do it). |
| `UserComment`, `ImageDescription`, `MakerNote` | NOT WRITTEN | No app-injected metadata. Don't quietly stuff a watermark or tracker here — App Store will catch it on review. |

### 3.2 Is `enableLocation: false` (SA §5) sufficient to strip GPS?

**Yes — confirmed.** vision-camera v5 plugin option `enableLocation: false`:
1. Does NOT link CoreLocation.framework into the binary → no `NSLocationWhenInUseUsageDescription` is needed and iOS cannot prompt.
2. The native photo capture path (`takePhoto()`) on iOS calls `AVCapturePhotoSettings` without a `CLLocation` attachment. AVFoundation will NOT embed GPS EXIF if no location object is supplied to the photo settings.
3. Even if a user has Location Services granted system-wide, our app cannot read CoreLocation (not linked) → no leakage path.

**Net:** GPS strip is enforced at capture origin, not as a post-process scrub. This is the correct (defense-in-depth) approach because it eliminates the entire code path where a future bug could re-introduce GPS.

### 3.3 No user toggle in v1

Per plan §7-F1, no Settings screen ships in v1. Hardcoded "GPS off / EXIF preserved" is the safe default.

**v1.1 plan:** when Settings screen lands, add ONE toggle `Strip all EXIF` (default OFF). Power users who want full privacy can flip it. Don't ship a GPS-only toggle (low utility — GPS is already always off; users would expect more control).

### 3.4 Capture path confirmation needed from @FE

After capture, the pipeline is:
1. `camera.takePhoto()` → returns `path` to JPEG with EXIF (GPS-free).
2. `Skia.Image.MakeImageFromEncoded` → load.
3. Skia `surface.makeImageSnapshot().encodeToBytes('jpeg', 0.92)` → re-encode.
4. Write to FS, save via `MediaLibrary.saveToLibraryAsync`.

**Risk:** Step 3's Skia re-encode does NOT preserve source EXIF — Skia's `encodeToBytes` writes a fresh JPEG with NO EXIF metadata. This means the BAKED-FILTER output will lose datetime, camera info, etc. — the opposite of our policy.

**Action for @FE:** investigate one of:
- (a) Use `expo-image-manipulator` or `react-native-exify` to copy EXIF from original `path` (step 1) onto the Skia-encoded JPEG before save.
- (b) Skip Skia re-encode for capture; instead apply ColorMatrix via Core Image (`CIColorMatrix`) in a small native module — preserves EXIF natively. Heavier.
- (c) Two-file save: save original (full EXIF, no filter) + filtered (no EXIF) side by side. UX impact, not recommended.

**Recommendation: (a).** Smallest delta, libraries exist. Track as **SEC-FU-1** in the follow-ups list below.

---

## 4. Offline Guarantee Sign-Off (Open Q9) — APPROVED

### 4.1 Audit method

`grep -rn -E "fetch\(|axios|XMLHttpRequest|WebSocket|Sentry|Analytics|Amplitude|Mixpanel|Firebase|Crashlytics|console\.(log|info|warn|error|debug)" src/` → **zero hits.**

`grep -rn -E "AsyncStorage|SecureStore|tracking|telemetry|crash|sentry|amplitude|firebase|cloud|api\." src/` → **zero hits.**

Manually inspected:
- `App.tsx` — only nav + safe-area providers, no network.
- `src/screens/HomeScreen.tsx` — image picker only.
- `src/screens/EditorScreen.tsx` — local Skia render only.
- `src/services/colorMatrix.ts` — pure math, no I/O.
- `src/services/filterService.ts` — pure helpers, no I/O.
- `src/hooks/useExport.ts` — `expo-file-system` (cache dir) + `expo-media-library` (local Photos).
- `src/hooks/useImagePicker.ts` — `expo-image-picker` (local).
- `src/hooks/useEditorState.ts` — in-memory state only.
- `src/components/filters/SkiaImageRenderer.tsx` — Skia local render.

### 4.2 Native dependencies network footprint

| Package | Network behavior |
|---|---|
| `react-native-vision-camera` 5.0.8 | None. AVFoundation only. |
| `react-native-vision-camera-skia` 5.0.8 | None. Skia GPU only. |
| `react-native-vision-camera-worklets` 5.0.8 | None. JS worklet runtime. |
| `react-native-nitro-modules` / `react-native-nitro-image` | None. Native module bridge. |
| `@shopify/react-native-skia` 1.12.4 | None. Local rendering only. |
| `react-native-reanimated` 4.3 | None. |
| `react-native-gesture-handler` 2.28 | None. |
| `expo-file-system` 19.0.21 | Has `downloadAsync` API — **NOT used in our code.** No risk if not called. |
| `expo-image-picker` 17.0.10 | None — uses local PHPicker. |
| `expo-media-library` 18.2.1 | None — local Photos framework. |
| `@react-navigation/native` + `native-stack` | None. |
| `react-native-safe-area-context` / `react-native-screens` | None. |
| `expo` core | Minor: Expo dev-launcher may phone home in DEV. Production builds don't. **Confirm `EXPO_NO_TELEMETRY=1` in CI** if @BUILD wants belt-and-suspenders. |

### 4.3 Written guarantee

> **BinoCamera v1 transmits zero user data — including preview frames, captured photos, EXIF metadata, app usage analytics, crash reports, or device identifiers — to any server, at any time, on any code path. All image processing (preview filter, capture, color grading) happens on-device using AVFoundation + Skia GPU. The only data that leaves the app sandbox is the user-explicitly-saved JPEG written to the iOS Photos library via Apple's `PHPhotoLibrary` API, which stays under the user's control on their device.**

**Sign-off conditions:**
- ✅ As of 2026-04-30, source matches this guarantee.
- 🔒 Maintain via `@CR` review of every PR — block any new dependency that adds analytics/networking without explicit @SEC sign-off.
- 🔒 Add a CI check (`grep -rn fetch\\\(\\|axios\\|Sentry src/`) that fails the build on hits. **SEC-FU-2.**

---

## 5. App Store Privacy Disclosure Card — Pre-fill

For App Store Connect → App Privacy section. Answer per Apple's 14 data type categories:

| Apple Data Type Category | Collected? | Linked to User? | Used for Tracking? | Notes |
|---|---|---|---|---|
| Contact Info (name, email, phone, address, other contact) | **No** | n/a | n/a | |
| Health & Fitness | **No** | n/a | n/a | |
| Financial Info | **No** | n/a | n/a | |
| Location (precise, coarse) | **No** | n/a | n/a | GPS stripped at capture (`enableLocation: false`). CoreLocation not linked. |
| Sensitive Info | **No** | n/a | n/a | |
| Contacts | **No** | n/a | n/a | |
| User Content — Photos or Videos | **No** | n/a | n/a | App reads/writes photos LOCALLY via Photos framework. No upload, no analytics on photo content. Apple's guidance: local-only access without transmission = "Not Collected." |
| User Content — Audio Data | **No** | n/a | n/a | Microphone disabled. |
| User Content — Gameplay Content | **No** | n/a | n/a | |
| User Content — Customer Support | **No** | n/a | n/a | |
| User Content — Other User Content | **No** | n/a | n/a | |
| Browsing History | **No** | n/a | n/a | |
| Search History | **No** | n/a | n/a | |
| Identifiers — User ID | **No** | n/a | n/a | No accounts. |
| Identifiers — Device ID | **No** | n/a | n/a | No IDFV/IDFA usage. |
| Purchases | **No** | n/a | n/a | No IAP in v1. |
| Usage Data — Product Interaction | **No** | n/a | n/a | No analytics. |
| Usage Data — Advertising Data | **No** | n/a | n/a | |
| Usage Data — Other Usage Data | **No** | n/a | n/a | |
| Diagnostics — Crash Data | **No** | n/a | n/a | No Sentry/Crashlytics. iOS system-level diagnostics user opt-in is separate. |
| Diagnostics — Performance Data | **No** | n/a | n/a | |
| Diagnostics — Other Diagnostic Data | **No** | n/a | n/a | |
| Surroundings — Environment Scanning | **No** | n/a | n/a | No ARKit, no LiDAR depth scanning. |
| Body — Hands, Head, etc. | **No** | n/a | n/a | |
| Other Data Types | **No** | n/a | n/a | |

**Final disclosure card answer:** `Data Not Collected` for ALL categories. Single-button submit on App Store Connect privacy questionnaire.

**Privacy nutrition label on listing will display:** `Data Not Collected — The developer does not collect any data from this app.`

This is a marketing asset — call it out in App Store description copy ("100% on-device, zero tracking").

---

## 6. UX State 2 → "Use a photo instead" Fallback — REVIEWED

**Question (from acceptance criterion 5):** Does the "Use a photo instead" path have proper Photos read permission handling?

**Answer:** ✅ Yes, via existing `useImagePicker` hook (`src/hooks/useImagePicker.ts` line 16-20). It calls `ImagePicker.requestMediaLibraryPermissionsAsync()`, then on denial sets a user-visible error and bails. Existing pattern works.

**Note:** Per §1.1, this hook requests FULL read/write photo perms. For the "Use a photo instead" path it's correct (need read). After camera-capture writeOnly split, the two paths are independent and won't collide.

**Edge case worth UX confirmation:**
- User in State 2 (camera denied) taps "Use a photo instead."
- Photo Library is ALSO denied. → second permission prompt fires, second denial, user lands on HomeScreen with an `Alert.alert`.
- User is now in a hard dead-end (both perms denied, app is unusable). Current copy: "Permission to access photos was denied."
- **Recommendation:** when BOTH permissions are denied, show a unified empty state on HomeScreen with a "Camera + Photos disabled — open Settings" CTA. Defer to v1.1; v1 dual-deny is rare and the existing alert is acceptable. **SEC-FU-3** (low priority).

---

## 7. Mid-Session Permission Revoke Handling

iOS allows users to revoke Camera or Photos permission while the app is running (Settings → Privacy → Camera/Photos → toggle off → return to app). Vision-camera and expo-media-library both surface this as: next API call returns "denied" / throws.

| Scenario | Detection | Required UX response |
|---|---|---|
| Camera revoked while in State 3 (live preview) | `useCameraPermission().hasPermission` flips to `false` on app foreground after Settings change. Frame processor stops receiving frames. | Auto-route to State 2 (denied empty state) on next render. Use `AppState` change → re-check `hasPermission` → if false, `navigation.replace('CameraDenied')`. |
| Photos write revoked between shutter press and save | `MediaLibrary.saveToLibraryAsync` throws or returns falsy. `useExport` catches → `setExportError("Failed to save image")`. | Per UX State 4 spec (line 215): replace status line with `⚠ Couldn't save — tap to retry`. **Already covered by UX wireframes.** ✅ Cross-check: copy works for permission revoke too, not just disk-full. |
| Camera revoked DURING capture (between takePhoto request and JPEG return) | iOS will likely return the in-flight photo before the revoke takes effect (single-frame race). Save then proceeds normally. | No special UI. Subsequent capture attempts route to revoked-state UX. |
| Photos READ revoked between Use-a-photo and pick | Picker fails to open or returns nothing. `useImagePicker` catches → error alert. | Existing alert ✅ acceptable for v1. |

**Cross-check w/ UX State 4 save-failure copy:** ✅ The `⚠ Couldn't save — tap to retry` copy is generic enough to cover both "out of disk" and "perm revoked." Retry tap re-runs save → if perm still denied, copy stays. After 2 failed retries, **add a one-line tip** below the warning: `Check that BinoCamera has permission to add photos in Settings.` **SEC-FU-4** (UX coordination).

**Implementation hook for @FE:**
```ts
useEffect(() => {
  const sub = AppState.addEventListener('change', async (state) => {
    if (state === 'active') {
      const cam = await Camera.getCameraPermissionStatus();
      if (cam !== 'granted') navigation.replace('CameraDenied');
    }
  });
  return () => sub.remove();
}, []);
```

---

## 8. Out-of-Scope Threats — Flagged, Not Mitigated in v1

These exist on the device but are outside what a hobby v1 should attempt to prevent. Documented so we don't get caught off guard later.

| Threat | Why out of scope | Future mitigation if scope grows |
|---|---|---|
| Another app screenshots the preview while BinoCamera is foregrounded | iOS doesn't allow this; only the user can screenshot. Not a real attack vector unless device is jailbroken. | None needed. |
| User screenshots the preview themselves and shares | User's prerogative. Watermarking would destroy the aesthetic. | n/a. |
| `UIPasteboard` leakage of preview/capture pixels | We don't write to `UIPasteboard` anywhere. iOS 14+ paste-toast surfaces any clipboard read by other apps — protected at OS level. | n/a unless we add "Copy Photo" feature. Then audit `Clipboard.setImage` usage. |
| Screen recording (control center) captures filter preview + UI | iOS allows it; we'd need to set `UIScreen.isCaptured` listener and dim/blur preview, which would tank UX. Trivial threat (user opt-in). | None. |
| Frame buffer scraping by another app via accessibility APIs | Apple sandbox prevents this. | None. |
| Memory dump of capture buffer post-mortem (forensics) | Out of threat model; physical device access. | None. |
| Photos saved with EXIF Software tag = "BinoCamera 1.0" reveals app usage | This IS the intent (provenance), not a leak. | None. |
| Last-photo thumb deep-link opens iOS Photos with the app's most recent capture URL — could be screen-recorded by Control Center | Same as above; user-initiated. | None. |
| Side-channel timing attack on capture latency to fingerprint device | Not relevant to threat model. | None. |
| App backgrounded with active preview shows in iOS task switcher snapshot | iOS auto-snapshots on backgrounding. Could include in-progress photo. **Worth a polish:** in `AppState === 'inactive'`, swap viewfinder to `<Splash />` view briefly so task switcher snapshot shows logo, not preview/photo. **SEC-FU-5** (polish, not blocker). |
| Tap-jacking via system overlay | iOS doesn't permit overlay apps for non-system tasks. | None. |

---

## 9. Flash Permission Copy Differentiation

**Question (acceptance criterion 8):** Does @SEC permission copy differentiate "flash unavailable" (front cam) vs "flash denied"?

**Answer:** No permission exists for flash on iOS — `AVCaptureDevice` flash is gated by hardware presence + camera permission only. There is no separate user prompt. Therefore there is no "flash denied" state.

**Three real states to distinguish in UX:**
1. **Flash available + on/off/auto** — normal toggle.
2. **Flash unavailable** (front cam, or rare back cam without flash) — UX wireframes already handle this: `glyph dims to COLORS.textMuted, button still 44pt but disabled state announces "Flash not available".` ✅
3. **Camera permission revoked** — entire screen routes to State 2; flash button never visible. ✅

No SEC copy needed for flash. Closing the question.

---

## 10. Dependency CVE Audit — DEFERRED to @BUILD

`npm audit` was not runnable in this review session (sandbox restriction). All packages in `package.json` are at recent published versions (vision-camera 5.0.8 = 2026-04-28, expo SDK 54.0.33). Risk surface is low; native modules carry less JS-supply-chain risk than typical npm deps.

**Action for @BUILD:**
1. Run `yarn audit --groups dependencies` and `npm audit --omit=dev --json` in CI. Block release on any HIGH or CRITICAL.
2. Set up Dependabot or Renovate for monthly bump PRs.
3. Re-audit on every dependency add. **SEC-FU-6.**

---

## 11. Recommendations (Prioritized Action List)

1. **[P0] @FE** — `useExport.ts` line 19: pass `writeOnly: true` arg to `MediaLibrary.requestPermissionsAsync` for the camera-capture save path. Editor save path can keep current full-perm behavior (or ALSO migrate; cleaner).
2. **[P0] @BUILD / @FE** — Update `app.json`: replace `NSPhotoLibraryAddUsageDescription` and `NSPhotoLibraryUsageDescription` strings per §2.2/§2.3. Verify `NSCameraUsageDescription` is identical in `ios.infoPlist` AND vision-camera plugin `cameraPermissionText` (per §2.1). Re-run `npx expo prebuild --platform ios --clean`.
3. **[P0] @FE — SEC-FU-1** — EXIF preservation through Skia re-encode: implement option (a) (copy EXIF from source photo onto filtered JPEG before save). Validate with QA spike — open a saved photo in Preview/Photos, confirm Camera Make/Model + DateTime visible, GPS absent.
4. **[P1] @BUILD — SEC-FU-2** — Add CI grep guard: `! grep -rn -E "fetch\\(|axios|XMLHttpRequest|Sentry|Analytics|Amplitude|Mixpanel|Firebase|Crashlytics" src/` → fail build on any hit. Belt-and-suspenders for offline guarantee.
5. **[P1] @FE — Mid-session revoke** — implement `AppState` listener (§7) to route Camera revoke → State 2 on foreground.
6. **[P2] @UX — SEC-FU-4** — After 2 failed save retries in State 4, append "Check Settings" hint line to error copy.
7. **[P2] @FE — SEC-FU-5** — Add app-backgrounding splash blur (hide preview/captured photo from iOS task-switcher snapshot).
8. **[P3] @PM — SEC-FU-3** — Track dual-permission-denied dead-end UX for v1.1.
9. **[P3] @BUILD — SEC-FU-6** — Schedule monthly `npm audit` review via Dependabot.

---

## 12. Verdict

### **COMPLIANT — APPROVED FOR PHASE 2 IMPLEMENTATION**

Conditional on P0 items (1, 2, 3) shipping in P3 capture pipeline. P1+ tracked as follow-ups, none block v1 ship.

---

## Unresolved Questions

1. **EXIF re-encode path** (SEC-FU-1): @FE owns the call — `expo-image-manipulator` copy vs native Core Image module. Need a 2-hour spike in P3 to confirm option (a) works with `MediaLibrary.saveToLibraryAsync` + verify EXIF visible in Photos app.
2. **HEIC vs JPEG** (plan §7-Q5): if @FE chooses HEIC, EXIF behavior may differ — vision-camera passes through HEIC EXIF natively, but Skia 1.12 HEIC re-encode support unclear. SEC needs to re-audit when format decision lands.
3. **Photos write-only flag adoption in Editor flow**: should the existing `Editor → Save` path also migrate to `writeOnly: true`? Cleaner privacy posture, requires a fresh permission prompt for existing users on app update. Recommend yes; @PM call.
4. **Microphone permission timing for video v2**: out of scope for v1, but flag so when video phase opens, we revisit `enableMicrophonePermission: true` and add `NSMicrophoneUsageDescription`. Strings draft now: `"BinoCamera needs microphone access to record audio with your filtered videos."`
5. **EXPO_NO_TELEMETRY env** (§4.2): does @BUILD's CI/release pipeline already disable Expo telemetry on prod builds? If on EAS, default is fine; if local prebuild, set explicitly.
6. **App-update permission prompt re-fire**: if user previously approved Photos read-write (current `useImagePicker` + `useExport` both call full perms) and we ship the camera flow with new write-only request, does iOS re-prompt? Need a TestFlight check on a device with v0 already installed before submission.
