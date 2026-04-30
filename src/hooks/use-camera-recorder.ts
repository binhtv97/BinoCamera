// ─── use-camera-recorder ─────────────────────────────────────────────────────
// v2.1 — RAW video recording (no Skia filter baked in). The user sees the
// filtered live preview, but the recorded file is unfiltered. v2.2 will
// introduce a custom encoder for filtered video — DO NOT attempt here.
//
// State machine: 'idle' | 'recording' | 'stopping' | 'saving'
//   idle      → tap START   → recording
//   recording → tap STOP    → stopping → (onFinished) → saving → idle
//   recording → onError                → idle (with error)
//
// Single-flight via useRef — double-tapping the record button cannot start
// two recordings or stop a non-existent one.

import { useCallback, useEffect, useRef, useState } from 'react';
import * as MediaLibrary from 'expo-media-library';
import {
  CommonResolutions,
  useVideoOutput,
  type CameraVideoOutput,
} from 'react-native-vision-camera';
import type { Recorder } from 'react-native-vision-camera';
import { mark, MARKS } from '../services/perf-marks';

export type RecordingState = 'idle' | 'recording' | 'stopping' | 'saving';

export interface UseCameraRecorderInput {
  /** Microphone permission grant — drives `enableAudio` flag. Silent if denied. */
  micGranted: boolean;
}

export interface UseCameraRecorder {
  videoOutput: CameraVideoOutput;
  recordingState: RecordingState;
  /** Elapsed recording duration in ms. Updated ~20Hz while recording. */
  elapsedMs: number;
  lastVideoUri: string | null;
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  clearLastVideo: () => void;
}

export function useCameraRecorder({
  micGranted,
}: UseCameraRecorderInput): UseCameraRecorder {
  // Output config — FHD 16:9 baseline. fileType 'mov' (iOS default; Android
  // ignores). Bitrate left to system pick (h265 negotiated by codec layer).
  const videoOutput = useVideoOutput({
    targetResolution: CommonResolutions.FHD_16_9,
    enableAudio: micGranted,
    fileType: 'mov',
  });

  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [lastVideoUri, setLastVideoUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Single-flight + recorder instance refs.
  const inFlight = useRef(false);
  const recorderRef = useRef<Recorder | null>(null);
  const startedAt = useRef<number | null>(null);
  const timerHandle = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerHandle.current != null) {
      clearInterval(timerHandle.current);
      timerHandle.current = null;
    }
  }, []);

  // Cleanup on unmount: stop any in-flight recording and clear timer.
  useEffect(() => {
    return () => {
      clearTimer();
      const r = recorderRef.current;
      if (r != null) {
        // Best-effort cancel on unmount (e.g. screen unmounted mid-record).
        r.cancelRecording().catch(() => {});
      }
    };
  }, [clearTimer]);

  const saveToLibrary = useCallback(async (filePath: string) => {
    setRecordingState('saving');
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (perm.status !== 'granted') {
      throw new Error('Permission to save videos was denied.');
    }
    await MediaLibrary.saveToLibraryAsync(filePath);
    mark(MARKS.VIDEO_SAVED);
  }, []);

  const startRecording = useCallback(async () => {
    if (inFlight.current || recordingState !== 'idle') return;
    inFlight.current = true;
    setError(null);
    setLastVideoUri(null);

    try {
      mark(MARKS.RECORDING_START);
      const recorder = await videoOutput.createRecorder({});
      recorderRef.current = recorder;

      await recorder.startRecording(
        (filePath, _reason) => {
          // onFinished — fires on stopRecording resolve OR maxDuration/size.
          // Bail out cleanly even if component unmounted mid-record.
          (async () => {
            try {
              await saveToLibrary(filePath);
              setLastVideoUri(filePath);
            } catch (e) {
              const msg = e instanceof Error ? e.message : 'Save failed.';
              // eslint-disable-next-line no-console
              console.warn('[useCameraRecorder] save error:', msg);
              setError(msg);
            } finally {
              recorderRef.current = null;
              startedAt.current = null;
              clearTimer();
              setElapsedMs(0);
              setRecordingState('idle');
            }
          })();
        },
        (err) => {
          // onError — recorder reported a failure mid-record.
          // eslint-disable-next-line no-console
          console.warn('[useCameraRecorder] recording error:', err.message);
          setError(err.message);
          recorderRef.current = null;
          startedAt.current = null;
          clearTimer();
          setElapsedMs(0);
          setRecordingState('idle');
        },
      );

      startedAt.current = Date.now();
      setElapsedMs(0);
      timerHandle.current = setInterval(() => {
        if (startedAt.current != null) {
          setElapsedMs(Date.now() - startedAt.current);
        }
      }, 50);
      setRecordingState('recording');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not start recording.';
      // eslint-disable-next-line no-console
      console.warn('[useCameraRecorder] start error:', msg);
      setError(msg);
      recorderRef.current = null;
      setRecordingState('idle');
    } finally {
      inFlight.current = false;
    }
  }, [recordingState, videoOutput, saveToLibrary, clearTimer]);

  const stopRecording = useCallback(async () => {
    if (recordingState !== 'recording') return;
    if (recorderRef.current == null) return;
    setRecordingState('stopping');
    mark(MARKS.RECORDING_STOP);
    try {
      await recorderRef.current.stopRecording();
      // 'saving' transition happens inside onFinished saveToLibrary call.
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Stop failed.';
      // eslint-disable-next-line no-console
      console.warn('[useCameraRecorder] stop error:', msg);
      setError(msg);
      recorderRef.current = null;
      startedAt.current = null;
      clearTimer();
      setElapsedMs(0);
      setRecordingState('idle');
    }
  }, [recordingState, clearTimer]);

  const clearLastVideo = useCallback(() => {
    setLastVideoUri(null);
  }, []);

  return {
    videoOutput,
    recordingState,
    elapsedMs,
    lastVideoUri,
    error,
    startRecording,
    stopRecording,
    clearLastVideo,
  };
}
