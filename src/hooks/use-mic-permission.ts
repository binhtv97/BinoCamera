// ─── use-mic-permission ──────────────────────────────────────────────────────
// v2.1 — wraps vision-camera's useMicrophonePermission so the rest of the app
// can speak in the same camera-permission shape.
//
// Audio in video recording is OPTIONAL. If the user denies the mic prompt,
// we still record video — silent. The recorder hook gates the
// `enableAudio` flag on `granted`, so a denied/undetermined mic permission
// transparently downgrades to video-only.
//
// Returns the same `{ status, requestPermission, granted, canRequestPermission }`
// shape as our wrappers around `useCameraPermission` so call-sites don't have
// to learn vision-camera's `hasPermission` naming.

import { useCallback } from 'react';
import { useMicrophonePermission as useNativeMicPermission } from 'react-native-vision-camera';
import type { PermissionStatus } from 'react-native-vision-camera';

export interface UseMicPermission {
  /** Raw vision-camera permission status. */
  status: PermissionStatus;
  /** Convenience flag — true iff status === 'granted'. */
  granted: boolean;
  /** Whether the system prompt can still be triggered. */
  canRequestPermission: boolean;
  /** Fires the system prompt; resolves to whether granted. */
  requestPermission: () => Promise<boolean>;
}

export function useMicPermission(): UseMicPermission {
  const native = useNativeMicPermission();

  // Wrap so callers always see the same identity-ish object shape; the
  // upstream hook re-renders on every status change so we just forward.
  const requestPermission = useCallback(async (): Promise<boolean> => {
    try {
      return await native.requestPermission();
    } catch {
      // Defensive: on simulator without mic, the bridge can throw.
      // Treat as denied so the recorder falls back to silent capture.
      return false;
    }
  }, [native]);

  return {
    status: native.status,
    granted: native.hasPermission,
    canRequestPermission: native.canRequestPermission,
    requestPermission,
  };
}
