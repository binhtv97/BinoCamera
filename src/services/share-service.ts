// ─── share-service ──────────────────────────────────────────────────────────
// Thin wrapper around React Native's built-in `Share` API. Opens the native
// iOS UIActivityViewController so the user can hand off the graded JPEG to
// Instagram, Messages, Mail, Files, etc. without leaving the editor.
//
// Why RN's Share and not `expo-sharing`: expo-sharing is not currently in
// deps, and the built-in API covers the photo-share use case 1:1 on iOS.
// If we later need richer behaviour (file mime hints, save-to-files affordance)
// we can swap to expo-sharing without changing call sites.
//
// All errors are caught + logged. The function never throws — callers branch
// on the boolean return.

import { Share } from 'react-native';

export interface ShareResult {
  /** True when iOS reported the share completed (action chosen or sheet closed normally). */
  succeeded: boolean;
  /** Optional name of the chosen activity (e.g. 'com.apple.UIKit.activity.SaveToCameraRoll'). */
  activityType?: string;
  /** True when the user explicitly dismissed without choosing an activity. */
  dismissed: boolean;
}

/**
 * Open the system share sheet with a local file URL. Resolves with a
 * description of how the user dismissed the sheet.
 */
export async function shareImage(fileUri: string): Promise<ShareResult> {
  try {
    const result = await Share.share(
      {
        url: fileUri,
        // `message` is included for cross-platform — Android puts both into the
        // intent; iOS shares the URL and ignores the message when both present.
      },
      {
        // Don't subjectify — iOS uses this when sharing via mail/messages.
        subject: 'BinoCamera photo',
      },
    );

    if (result.action === Share.sharedAction) {
      return {
        succeeded: true,
        activityType: result.activityType ?? undefined,
        dismissed: false,
      };
    }
    // dismissedAction
    return { succeeded: false, dismissed: true };
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn(
      '[share-service] share failed:',
      e instanceof Error ? e.message : e,
    );
    return { succeeded: false, dismissed: false };
  }
}
