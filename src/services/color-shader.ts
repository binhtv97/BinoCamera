// ─── color-shader ──────────────────────────────────────────────────────────
// JS-side bridge to `color-shader-source.ts`. Builds:
//   • a memoised compiled SkRuntimeEffect (one per process),
//   • an SkImageFilter wrapping the runtime effect (the editor & capture
//     paths both use this — applied to a paint via `setImageFilter`).
//
// Uniform construction lives in `color-shader-uniforms.ts` (re-exported here
// for back-compat with existing imports — capture-pipeline still references
// the legacy `flattenUniforms`/`uniformsFromGrade` helpers).
//
// Why an ImageFilter and not a ColorFilter: `@shopify/react-native-skia@2.6.2`
// does NOT expose `SkRuntimeEffect.makeColorFilter()` on the JSI bridge.
// `Skia.ImageFilter.MakeRuntimeShader(builder, "source", null)` IS exposed
// and produces an equivalent paint-level filter that fixes the blank-photo
// preview seen with `<RuntimeShader>` as an `<Image>` child shader.
//
// Consumers:
//   • SkiaImageRenderer.tsx — wraps <Image> in <Group layer={paint}> where
//                              paint.setImageFilter(getColorImageFilter(adj)).
//   • capture-pipeline.ts   — paint.setImageFilter + canvas.drawImage.
//
// Identity rule: every adjustment field has an identity value such that
// undefined inputs produce zero visual change.

import {
  Skia,
  type SkImageFilter,
  type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import type { ImageAdjustments } from '../types';
import { COLOR_SHADER_SKSL } from './color-shader-source';
import {
  buildColorUniforms,
  uniformsFromGrade,
  type ColorShaderUniforms,
} from './color-shader-uniforms';

// Re-export uniform helpers so external callers (capture-pipeline,
// potential test utilities) can keep importing from this barrel-style module.
export {
  buildColorUniforms,
  uniformsFromGrade,
  flattenUniforms,
} from './color-shader-uniforms';
export type { ColorShaderUniforms } from './color-shader-uniforms';

let cachedEffect: SkRuntimeEffect | null = null;

/**
 * Lazy-compile the SkSL once per process. Throws if compilation fails.
 *
 * Note: this is a SHADER-style runtime effect (signature `half4 main(float2)`
 * with `uniform shader source`). It is consumed via
 * `Skia.ImageFilter.MakeRuntimeShader(builder, "source", null)` so the source
 * image is auto-bound by the ImageFilter pipeline. The legacy capture path
 * which used `effect.makeShaderWithChildren()` has been replaced by the
 * ImageFilter path — see `getColorImageFilter()` below.
 */
export function getColorShaderEffect(): SkRuntimeEffect {
  if (cachedEffect != null) return cachedEffect;
  const eff = Skia.RuntimeEffect.Make(COLOR_SHADER_SKSL);
  if (eff == null) {
    throw new Error('Failed to compile BinoCamera color SkSL shader');
  }
  cachedEffect = eff;
  return eff;
}

/** Internal: build a fully-prepared SkRuntimeShaderBuilder from named uniforms. */
function buildRuntimeShaderBuilder(uniforms: ColorShaderUniforms) {
  const effect = getColorShaderEffect();
  const builder = Skia.RuntimeShaderBuilder(effect);
  for (const [name, value] of Object.entries(uniforms)) {
    builder.setUniform(name, value as readonly number[]);
  }
  return builder;
}

/**
 * Build an SkImageFilter that applies the v1.3 color pipeline to whatever
 * image the paint is drawing. This is the canonical builder for both the
 * preview (Editor) and the save (capture) paths in v2.6.2.
 *
 * `Skia.ImageFilter.MakeRuntimeShader` produces an SkImageFilter that, when
 * attached via `paint.setImageFilter(...)`, evaluates the SkSL with the
 * source bitmap auto-bound to the `source` child shader.
 */
export function getColorImageFilter(
  adjustments: ImageAdjustments,
): SkImageFilter {
  const builder = buildRuntimeShaderBuilder(buildColorUniforms(adjustments));
  const filter = Skia.ImageFilter.MakeRuntimeShader(builder, 'source', null);
  if (filter == null) {
    throw new Error('Failed to create runtime image filter');
  }
  return filter;
}

/**
 * Same as `getColorImageFilter` but accepts the shape used by the capture
 * pipeline (either ImageAdjustments OR a flat 20-element ColorMatrix).
 */
export function getColorImageFilterFromGrade(
  grade: ImageAdjustments | readonly number[],
): SkImageFilter {
  const builder = buildRuntimeShaderBuilder(uniformsFromGrade(grade));
  const filter = Skia.ImageFilter.MakeRuntimeShader(builder, 'source', null);
  if (filter == null) {
    throw new Error('Failed to create runtime image filter');
  }
  return filter;
}
