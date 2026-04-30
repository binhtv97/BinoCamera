// ─── grid-overlay ──────────────────────────────────────────────────────────
// P4 rule-of-thirds grid. Pure Skia <Canvas> + <Path> — no images. 2pt
// textPrimary lines at 30% opacity. Mounted absolute-fill above the
// SkiaCamera but below shutter/strip chrome. Toggleable from top bar.
//
// Lines: 2 verticals at x=W/3, x=2W/3; 2 horizontals at y=H/3, y=2H/3.

import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { COLORS } from '../../constants/theme';

// ─── Props ───────────────────────────────────────────────────────────────────

interface Props {
  visible: boolean;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function GridOverlay({ visible }: Props): React.ReactElement | null {
  const { width: w, height: h } = useWindowDimensions();

  const path = React.useMemo(() => {
    // Skia 2.x: PathBuilder is the non-deprecated builder API.
    const b = Skia.PathBuilder.Make();
    // Verticals
    b.moveTo(w / 3, 0);
    b.lineTo(w / 3, h);
    b.moveTo((2 * w) / 3, 0);
    b.lineTo((2 * w) / 3, h);
    // Horizontals
    b.moveTo(0, h / 3);
    b.lineTo(w, h / 3);
    b.moveTo(0, (2 * h) / 3);
    b.lineTo(w, (2 * h) / 3);
    return b.detach();
  }, [w, h]);

  if (!visible) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill}>
        <Path
          path={path}
          color={COLORS.textPrimary}
          opacity={0.3}
          style="stroke"
          strokeWidth={1}
        />
      </Canvas>
    </View>
  );
}
