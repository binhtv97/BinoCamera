// ─── skia-icon ──────────────────────────────────────────────────────────────
// Tiny renderer for SVG-path glyphs in `src/constants/icon-paths.ts`. Uses
// `@shopify/react-native-skia` <Canvas> + <Path> declarative API so glyphs
// render on the same Skia pipeline as the camera viewfinder filter (no extra
// font/SVG runtime). Per UX rev 2026-04-30 icon strategy — single primitive
// reused from P1 onward.
//
// Renders unfilled, stroked. Caller controls size/colour/stroke width.

import React from 'react';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import type { ViewStyle } from 'react-native';
import { ICON_VIEWBOX, IconPath, type IconName } from '../../constants/icon-paths';

// ─── Props ───────────────────────────────────────────────────────────────────

export interface SkiaIconProps {
  name: IconName;
  size?: number;          // default 24pt
  color?: string;         // default white
  strokeWidth?: number;   // default 2pt (in viewbox units, scaled with size)
  style?: ViewStyle;      // optional wrapper style
}

// ─── Component ───────────────────────────────────────────────────────────────

export function SkiaIcon({
  name,
  size = 24,
  color = '#FFFFFF',
  strokeWidth = 2,
  style,
}: SkiaIconProps): React.ReactElement {
  // Build Skia path from the raw SVG path string. MakeFromSVGString returns
  // null on invalid input; in dev we fall back to an empty path so the glyph
  // simply doesn't render rather than crashing the screen.
  const path = React.useMemo(() => {
    return Skia.Path.MakeFromSVGString(IconPath[name]) ?? Skia.Path.Make();
  }, [name]);

  // Scale path uniformly from the 24x24 design viewbox to requested size.
  const scale = size / ICON_VIEWBOX;

  return (
    <Canvas style={[{ width: size, height: size }, style]}>
      <Path
        path={path}
        color={color}
        style="stroke"
        strokeWidth={strokeWidth}
        strokeJoin="round"
        strokeCap="round"
        transform={[{ scale }]}
      />
    </Canvas>
  );
}
