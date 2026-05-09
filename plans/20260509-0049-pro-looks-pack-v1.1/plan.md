---
title: "v1.1 Pro Looks Pack — 5 advanced presets exploiting full v1.3 engine"
description: "Add 5 cinematic/stylized presets that use split-tone, HSL per-band, and tone curve — capability currently unused by the 23 builtins."
status: pending
priority: P1
effort: 1.5d
branch: dev
tags: [presets, color-grading, v1.1, pro-looks]
created: 2026-05-09
---

# Plan — v1.1 Pro Looks Pack

**Created:** 2026-05-09
**Status:** Planned — locked-in decisions below; ready to execute
**Depends on:** v1.0 shipped + 23 builtin presets merged (Hướng A, done 2026-05-09)

---

## 1. Goal

Ship 5 preset cao cấp tận dụng full v1.3 engine (HSL per-band + split-tone + tone curve) — capability hiện đang **bỏ phí 60%** vì 23 builtin presets đều chỉ dùng 10 knob cơ bản. Các look này không thể fake bằng matrix-only path.

## 2. Scope (the 5 Pro Looks)

| ID | Tên | Engine features dùng | Tại sao đáng làm |
|---|---|---|---|
| `teal_orange` | Teal & Orange | split-tone (shadow=teal 200°, highlight=orange 30°) + sat 0.95 + contrast 1.15 | Hollywood blockbuster — không thể fake bằng knob cơ bản |
| `cross_process` | Cross Process | split-tone + tone curve S-cong + HSL (giảm sat green/aqua) | Phim sai chemistry — yellow highlights, cyan shadows |
| `korean_bright` | Hàn Quốc Bright | tone curve nâng shadow + HSL (giảm sat skin orange/red, đẩy lum highlights) + fade 0.18 | Trend lớn ở VN/Asia |
| `bleach_bypass` | Bleach Bypass | tone curve high contrast + sat 0.45 + HSL (giảm sat all bands ~50%) | Saving Private Ryan / war film |
| `cyanotype` | Cyanotype | sat 0 + split-tone all-blue (shadow=blue 220°, highlight=cyan 195°) | Alternative process — không app khác có |

## 3. Locked-in Decisions

1. **File split.** `presets.ts` becomes a barrel that re-exports merged `FILM_PRESETS` from `presets-classic.ts` (23 builtins) + `presets-pro.ts` (5 new). All caller imports unchanged. Honors 200-line cap.
2. **No category tabs UI in v1.1** — defer to v1.2.
3. **Naming.** Plain IDs (`teal_orange`, etc.) + new required `category` field on `FilmPreset`. Categories: `'classic' | 'bw' | 'cinema' | 'vintage' | 'pro'`. All 5 Pro Looks get `category: 'pro'`. The 23 existing presets are backfilled.
4. **Editor visibility.** Pro Looks render in both PresetStrip (camera) and EditorPresetList (editor) automatically — both consume `usePresets()` which already merges builtins. No editor code change needed; Phase 04 verifies.

## 4. Phases

| # | File | Title | Blocks |
|---|---|---|---|
| 01 | [phase-01-add-category-field-to-preset-type.md](./phase-01-add-category-field-to-preset-type.md) | Add `category` field to `FilmPreset` + backfill 23 builtins | 02, 03 |
| 02 | [phase-02-split-presets-into-classic-and-pro-files.md](./phase-02-split-presets-into-classic-and-pro-files.md) | Split `presets.ts` into classic + pro files (barrel re-export) | 03 |
| 03 | [phase-03-implement-five-pro-looks-presets.md](./phase-03-implement-five-pro-looks-presets.md) | Implement 5 Pro Looks in `presets-pro.ts` (spike values + author entries) | 04 |
| 04 | [phase-04-verify-end-to-end-and-ship.md](./phase-04-verify-end-to-end-and-ship.md) | E2E verification on iPhone 16 Pro + roadmap/changelog update | — |

## 5. Key Dependencies

- v1.3 engine already supports the full uniform set (`buildColorUniforms` in `src/services/color-shader-uniforms.ts`); partial v1.3 fields default to identity — no engine work needed.
- Capture pipeline `uniformsFromGrade(adjustments)` overload accepts full ImageAdjustments → R3 invariant intact for Pro presets.
- Spike-on-device requires the `CameraSpike` screen (registered in App.tsx, no Home affordance — debug deep link).

## 6. Success Criteria

- 5 new presets render correctly on preview AND capture (R3 invariant — same matrix path via `uniformsFromGrade`).
- No fps regression vs v1.0 (still 30 fps target on **iPhone 16 Pro** — calibration device).
- Visual feel of each Pro preset is **qualitatively distinct** from any of the 23 classic presets.
- File-size cap respected post-split (each file under 200L).

## 7. Out of Scope

- Custom user presets via HSL/split-tone editor — already shipped in v1.3 editor.
- LUT (.cube) import — defer to v1.2.
- Preset thumbnails using actual sample image — defer to v1.2 (currently solid hex swatch).
- Category tabs UI — defer to v1.2.
