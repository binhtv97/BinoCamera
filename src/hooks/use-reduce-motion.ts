// ─── use-reduce-motion ──────────────────────────────────────────────────────
// Subscribes to AccessibilityInfo.isReduceMotionEnabled and updates state on
// preference change. Used by camera animations to drop scale/spring effects
// in favour of opacity-only transitions per UX motion section Reduce Motion
// override.

import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (mounted) setReduceMotion(v);
    });
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduceMotion;
}
