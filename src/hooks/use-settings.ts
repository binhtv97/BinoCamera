// ─── use-settings ────────────────────────────────────────────────────────────
// v1.1 user settings, persisted via AsyncStorage. One JSON blob under a single
// key for atomic writes. Defaults preserve v1 behavior so existing users see
// no functional change until they touch the Settings screen.
//
// Settings:
//   - postCaptureReview ('modal' default): post-capture modal vs instant toast
//   - jpegQuality (92 default): JPEG encode quality 70-100 (segmented control)
//   - exifMode ('preserve' default): preserve full EXIF vs strip to minimal
//   - favoritesOnly (false default): preset strip filters to favorited only
//   - relimitedRePrompt (false default): re-prompt MediaLibrary when granted
//                                        as Limited Library (T4 fallback)
//
// Failure modes:
//   AsyncStorage read failure → fall back to defaults silently with console.warn
//   AsyncStorage write failure → retry once, then console.warn (no UI surface)
//
// `isReady` is false until the initial load resolves; consumers show their
// current UI optimistically with default values during that moment (no
// blocking spinner — the load is typically <10ms).

import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'binocamera/settings/v1';

export type PostCaptureReviewMode = 'modal' | 'instant';
export type ExifMode = 'preserve' | 'minimal';

export interface Settings {
  postCaptureReview: PostCaptureReviewMode;
  jpegQuality: number;        // valid range: 70-100
  exifMode: ExifMode;
  favoritesOnly: boolean;
  relimitedRePrompt: boolean; // T4 — opt-in Limited Library re-prompt
}

const DEFAULTS: Settings = {
  postCaptureReview: 'modal',
  jpegQuality: 92,
  exifMode: 'preserve',
  favoritesOnly: false,
  relimitedRePrompt: false,
};

// Coerce arbitrary parsed JSON into a valid Settings object. Unknown / out-of-
// range values fall back to defaults — protects against forward-compat issues
// when a future v1.2 might write fields this build doesn't know.
function normalize(raw: unknown): Settings {
  if (raw == null || typeof raw !== 'object') return DEFAULTS;
  const o = raw as Record<string, unknown>;
  return {
    postCaptureReview:
      o.postCaptureReview === 'instant' ? 'instant' : 'modal',
    jpegQuality:
      typeof o.jpegQuality === 'number' &&
      o.jpegQuality >= 70 &&
      o.jpegQuality <= 100
        ? Math.round(o.jpegQuality)
        : DEFAULTS.jpegQuality,
    exifMode: o.exifMode === 'minimal' ? 'minimal' : 'preserve',
    favoritesOnly: o.favoritesOnly === true,
    relimitedRePrompt: o.relimitedRePrompt === true,
  };
}

export interface UseSettings extends Settings {
  isReady: boolean;
  setPostCaptureReview: (mode: PostCaptureReviewMode) => void;
  setJpegQuality: (q: number) => void;
  setExifMode: (m: ExifMode) => void;
  setFavoritesOnly: (v: boolean) => void;
  setRelimitedRePrompt: (v: boolean) => void;
}

export function useSettings(): UseSettings {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [isReady, setIsReady] = useState(false);

  // Skip the first persist (initial-load state -> setSettings) so we don't
  // round-trip the defaults to disk on first mount.
  const skipNextPersist = useRef(true);

  // Load on mount.
  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (cancelled) return;
        if (raw != null) {
          try {
            setSettings(normalize(JSON.parse(raw)));
          } catch (e) {
            // eslint-disable-next-line no-console
            console.warn('[useSettings] parse failed, using defaults:', e);
          }
        }
        setIsReady(true);
      })
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.warn('[useSettings] read failed, using defaults:', e);
        setIsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist whenever settings change (atomic single-key write).
  useEffect(() => {
    if (skipNextPersist.current) {
      skipNextPersist.current = false;
      return;
    }
    const payload = JSON.stringify(settings);
    let attempts = 0;
    const tryWrite = (): void => {
      AsyncStorage.setItem(STORAGE_KEY, payload).catch((e) => {
        attempts += 1;
        if (attempts < 2) {
          tryWrite();
          return;
        }
        // eslint-disable-next-line no-console
        console.warn('[useSettings] write failed after retry:', e);
      });
    };
    tryWrite();
  }, [settings]);

  // Setters — each merges one field. Stable identity via useCallback.
  const setPostCaptureReview = useCallback((mode: PostCaptureReviewMode) => {
    setSettings((s) => ({ ...s, postCaptureReview: mode }));
  }, []);
  const setJpegQuality = useCallback((q: number) => {
    const clamped = Math.max(70, Math.min(100, Math.round(q)));
    setSettings((s) => ({ ...s, jpegQuality: clamped }));
  }, []);
  const setExifMode = useCallback((m: ExifMode) => {
    setSettings((s) => ({ ...s, exifMode: m }));
  }, []);
  const setFavoritesOnly = useCallback((v: boolean) => {
    setSettings((s) => ({ ...s, favoritesOnly: v }));
  }, []);
  const setRelimitedRePrompt = useCallback((v: boolean) => {
    setSettings((s) => ({ ...s, relimitedRePrompt: v }));
  }, []);

  return {
    ...settings,
    isReady,
    setPostCaptureReview,
    setJpegQuality,
    setExifMode,
    setFavoritesOnly,
    setRelimitedRePrompt,
  };
}
