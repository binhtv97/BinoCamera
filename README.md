# BinoCamera — Film Color Grading App

A minimal, aesthetic Expo (React Native) app for photo color grading with a film photography look.

---

## Quick Start

```bash
# 1. Install dependencies (already done if you cloned this folder)
npm install

# 2. Start Expo dev server
npx expo start

# 3. Scan QR code with Expo Go app (iOS / Android)
```

---

## Project Structure

```
src/
├── types/          # TypeScript types (ImageAdjustments, FilmPreset, EditorState…)
├── constants/
│   ├── theme.ts    # Dark color palette, spacing, border radii
│   ├── defaults.ts # Default adjustment values + slider ranges
│   └── presets.ts  # Built-in film presets (Portra, Fuji, Ilford, etc.)
├── hooks/
│   ├── useEditorState.ts   # Adjustment state + undo/redo history
│   ├── useImagePicker.ts   # expo-image-picker wrapper with permission handling
│   └── useExport.ts        # Save image to device media library
├── screens/
│   ├── HomeScreen.tsx      # Landing screen with image picker
│   └── EditorScreen.tsx    # Main editor — preset strip + controls
└── components/             # (populated in next phase)
    ├── ui/
    ├── filters/
    ├── controls/
    └── compare/
```

---

## Film Presets Included

| Preset        | Vibe                                    |
|---------------|-----------------------------------------|
| Portra 400    | Warm, creamy, gentle contrast           |
| Kodak Gold    | Rich golden tones, high-contrast summer |
| Fuji Superia  | Cool greens, natural daylight           |
| Ilford HP5    | Classic B&W with punchy grain           |
| Vintage 70s   | Faded, warm, heavy vignette             |
| CineStill 800T| Cinematic, tungsten-balanced            |

---

## Next Steps (Phase 2)

- [ ] Wire react-native-skia for real-time GPU image processing
- [ ] Build manual adjustment sliders with react-native-reanimated
- [ ] Before/After swipe comparison component
- [ ] Grain & dust overlay rendering
- [ ] Custom preset creation & saving
