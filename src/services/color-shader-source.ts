// ─── color-shader-source ───────────────────────────────────────────────────
// SkSL source for the v1.3 color pipeline:
//   1. ColorMatrix    (existing 10 knobs baked into a 4x5 matrix)
//   2. Tone Curve     (cubic spline through 4 anchors, per-channel)
//   3. HSL per-band   (8 bands × Hue/Sat/Lum)
//   4. Split Toning   (luminance-gated tint blend)
//
// Pipeline-stage signature: this SkSL is a SHADER effect (not a color filter)
// — `uniform shader source` + `half4 main(float2 xy)`. We deliberately keep
// it that way because `@shopify/react-native-skia@2.6.2` does NOT expose
// `SkRuntimeEffect.makeColorFilter()` on the JSI bridge; only `makeShader`
// and `makeShaderWithChildren` are wired up (see
// `cpp/api/JsiSkRuntimeEffect.h`). The proven equivalent path that fixes
// the blank-preview issue is `Skia.ImageFilter.MakeRuntimeShader(builder,
// "source", null)` — the runtime effect is invoked as an SkImageFilter
// (auto-binds the source image to the named child shader), then attached
// to a paint via `paint.setImageFilter(...)`. This composes the same way
// `<ColorMatrix>` does (both are ImageFilter-shaped from the paint's POV)
// and renders reliably as an `<Image>` filter.
//
// The shader expects pre-multiplied / non-pre-multiplied half4 from `source`
// — Skia's standard image shader is non-pre-multiplied straight RGBA.
//
// All inputs default to identity so undefined adjustments produce zero visual
// change. JS-side builder packs uniforms in `color-shader.ts`.
//
// Uniform layout — KEEP IN SYNC with builder:
//   cmRows0..3        : float4    rows of ColorMatrix (RGB→RGB factors only;
//                                  alpha row not modified — premul preserved)
//   cmBias            : float4    additive bias (R,G,B,A)
//   toneCurveX        : float4    4 input X anchors in [0..1]
//   toneCurveY        : float4    4 output Y anchors in [0..1]
//   hslHueRGYG        : float4    hue shifts (red,orange,yellow,green) in radians
//   hslHueABPM        : float4    hue shifts (aqua,blue,purple,magenta)
//   hslSatRGYG        : float4    1+sat multipliers, first 4 bands
//   hslSatABPM        : float4    1+sat multipliers, last 4 bands
//   hslLumRGYG        : float4    luminance offsets, first 4 bands
//   hslLumABPM        : float4    luminance offsets, last 4 bands
//   splitShadowTint   : float4    RGB tint + amount [0..1] in alpha slot
//   splitHighlightTint: float4    RGB tint + amount [0..1]

export const COLOR_SHADER_SKSL = /* glsl */ `
uniform shader source;
uniform float4 cmRow0;
uniform float4 cmRow1;
uniform float4 cmRow2;
uniform float4 cmBias;
uniform float4 toneCurveX;
uniform float4 toneCurveY;
uniform float4 hslHueRGYG;
uniform float4 hslHueABPM;
uniform float4 hslSatRGYG;
uniform float4 hslSatABPM;
uniform float4 hslLumRGYG;
uniform float4 hslLumABPM;
uniform float4 splitShadowTint;
uniform float4 splitHighlightTint;

// ─── Tone Curve ─────────────────────────────────────────────────────────────
// Piecewise-linear interpolation between the 4 anchors. Cheaper than a true
// cubic spline and visually indistinguishable for 4 control points; identity
// y=x at evenly-spaced anchors produces the identity transform.
half applyCurve(half v) {
  half x0 = half(toneCurveX.x); half y0 = half(toneCurveY.x);
  half x1 = half(toneCurveX.y); half y1 = half(toneCurveY.y);
  half x2 = half(toneCurveX.z); half y2 = half(toneCurveY.z);
  half x3 = half(toneCurveX.w); half y3 = half(toneCurveY.w);
  half y = v;
  half eps = half(0.0001);
  if (v <= x1) {
    half t = clamp((v - x0) / max(x1 - x0, eps), half(0.0), half(1.0));
    y = mix(y0, y1, t);
  } else if (v <= x2) {
    half t = clamp((v - x1) / max(x2 - x1, eps), half(0.0), half(1.0));
    y = mix(y1, y2, t);
  } else {
    half t = clamp((v - x2) / max(x3 - x2, eps), half(0.0), half(1.0));
    y = mix(y2, y3, t);
  }
  return clamp(y, half(0.0), half(1.0));
}

// ─── RGB <-> HSL conversions ────────────────────────────────────────────────
// Standard formulas. Hue in [0..1) (turns), saturation/lightness in [0..1].
half3 rgb2hsl(half3 c) {
  half mx = max(c.r, max(c.g, c.b));
  half mn = min(c.r, min(c.g, c.b));
  half d  = mx - mn;
  half l  = (mx + mn) * half(0.5);
  half s = half(0.0);
  half h = half(0.0);
  if (d > half(0.0)) {
    s = (l < half(0.5)) ? d / (mx + mn) : d / (half(2.0) - mx - mn);
    if (mx == c.r) {
      h = (c.g - c.b) / d + (c.g < c.b ? half(6.0) : half(0.0));
    } else if (mx == c.g) {
      h = (c.b - c.r) / d + half(2.0);
    } else {
      h = (c.r - c.g) / d + half(4.0);
    }
    h /= half(6.0);
  }
  return half3(h, s, l);
}

half hue2rgb(half p, half q, half t) {
  if (t < half(0.0)) t += half(1.0);
  if (t > half(1.0)) t -= half(1.0);
  if (t < half(0.16666667)) return p + (q - p) * half(6.0) * t;
  if (t < half(0.5))        return q;
  if (t < half(0.66666667)) return p + (q - p) * (half(0.66666667) - t) * half(6.0);
  return p;
}

half3 hsl2rgb(half3 hsl) {
  half h = hsl.x; half s = hsl.y; half l = hsl.z;
  if (s <= half(0.0)) return half3(l, l, l);
  half q = l < half(0.5) ? l * (half(1.0) + s) : l + s - l * s;
  half p = half(2.0) * l - q;
  return half3(
    hue2rgb(p, q, h + half(0.33333333)),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - half(0.33333333))
  );
}

// ─── HSL band weighting ─────────────────────────────────────────────────────
// Each pixel's hue is mapped to a weight per band via a Gaussian-like falloff
// so a pixel near "orange" influences the orange band most but smoothly
// transitions to red/yellow neighbors. Centers correspond to:
//   red=0°, orange=30°, yellow=60°, green=120°,
//   aqua=180°, blue=220°, purple=280°, magenta=320°.
// Per-band weight uses cosine-of-hue-difference, clamped to [0,1].
half bandWeight(half hueTurns, half centerDeg) {
  half hueDeg = hueTurns * half(360.0);
  half d = abs(hueDeg - centerDeg);
  d = min(d, half(360.0) - d);
  // 30° = full transition radius. Beyond 60° = zero weight.
  return clamp(half(1.0) - d / half(60.0), half(0.0), half(1.0));
}

half3 applyHSL(half3 rgb) {
  half3 hsl = rgb2hsl(rgb);
  half h = hsl.x; half s = hsl.y; half l = hsl.z;

  // Compute weights for each of the 8 bands.
  half wR = bandWeight(h, half(  0.0));
  half wO = bandWeight(h, half( 30.0));
  half wY = bandWeight(h, half( 60.0));
  half wG = bandWeight(h, half(120.0));
  half wA = bandWeight(h, half(180.0));
  half wB = bandWeight(h, half(220.0));
  half wP = bandWeight(h, half(280.0));
  half wM = bandWeight(h, half(320.0));

  // Hue shift: weighted sum of band hue offsets (in turns; uniform stores radians).
  // 1 turn = 2π rad → divide by 2π.
  half twoPi = half(6.2831853);
  half hueDelta =
      wR * half(hslHueRGYG.x) + wO * half(hslHueRGYG.y)
    + wY * half(hslHueRGYG.z) + wG * half(hslHueRGYG.w)
    + wA * half(hslHueABPM.x) + wB * half(hslHueABPM.y)
    + wP * half(hslHueABPM.z) + wM * half(hslHueABPM.w);
  h = fract(h + hueDelta / twoPi + half(1.0));

  // Saturation: weighted blend of multipliers. Identity = 1.
  half satMul =
      wR * half(hslSatRGYG.x) + wO * half(hslSatRGYG.y)
    + wY * half(hslSatRGYG.z) + wG * half(hslSatRGYG.w)
    + wA * half(hslSatABPM.x) + wB * half(hslSatABPM.y)
    + wP * half(hslSatABPM.z) + wM * half(hslSatABPM.w);
  half wSum = wR + wO + wY + wG + wA + wB + wP + wM;
  if (wSum > half(0.0001)) {
    half avgMul = satMul / wSum;
    s = clamp(s * mix(half(1.0), avgMul, clamp(wSum, half(0.0), half(1.0))), half(0.0), half(1.0));
  }

  // Luminance: weighted sum of additive offsets.
  half lumDelta =
      wR * half(hslLumRGYG.x) + wO * half(hslLumRGYG.y)
    + wY * half(hslLumRGYG.z) + wG * half(hslLumRGYG.w)
    + wA * half(hslLumABPM.x) + wB * half(hslLumABPM.y)
    + wP * half(hslLumABPM.z) + wM * half(hslLumABPM.w);
  l = clamp(l + lumDelta, half(0.0), half(1.0));

  return hsl2rgb(half3(h, s, l));
}

half4 main(float2 xy) {
  half4 c = source.eval(xy);
  half3 rgb = c.rgb;

  // 1. ColorMatrix — RGB only (alpha untouched). Bias is added separately.
  half3 graded = half3(
    half(cmRow0.x) * rgb.r + half(cmRow0.y) * rgb.g + half(cmRow0.z) * rgb.b + half(cmBias.x),
    half(cmRow1.x) * rgb.r + half(cmRow1.y) * rgb.g + half(cmRow1.z) * rgb.b + half(cmBias.y),
    half(cmRow2.x) * rgb.r + half(cmRow2.y) * rgb.g + half(cmRow2.z) * rgb.b + half(cmBias.z)
  );
  graded = clamp(graded, half3(half(0.0)), half3(half(1.0)));

  // 2. Tone Curve per-channel.
  graded.r = applyCurve(graded.r);
  graded.g = applyCurve(graded.g);
  graded.b = applyCurve(graded.b);

  // 3. HSL per-band.
  graded = applyHSL(graded);

  // 4. Split Toning — shadows tint blends in dark regions, highlights in
  // bright regions. Luma uses BT.601 to match the saturationMatrix weights.
  half luma = dot(graded, half3(half(0.299), half(0.587), half(0.114)));
  half shadowMask    = smoothstep(half(0.5), half(0.0), luma) * half(splitShadowTint.w);
  half highlightMask = smoothstep(half(0.5), half(1.0), luma) * half(splitHighlightTint.w);
  graded = mix(graded, half3(splitShadowTint.xyz),    shadowMask);
  graded = mix(graded, half3(splitHighlightTint.xyz), highlightMask);

  return half4(graded, c.a);
}
`;
