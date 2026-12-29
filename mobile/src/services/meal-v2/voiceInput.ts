import type { VoiceInputAvailability, VoiceInputProvider } from './types';

/**
 * Pluggable voice recognition seam for future native STT (e.g. expo-speech-recognition).
 * Honest by default: NEVER fakes transcripts when no native STT plugin is installed.
 */

let registeredProvider: VoiceInputProvider | null = null;

export const DEFAULT_DICTATION_HINT =
  'Use the microphone icon on your keyboard to dictate in English, Hindi or Hinglish.';

export function registerVoiceProvider(provider: VoiceInputProvider | null): void {
  registeredProvider = provider;
}

export function getRegisteredVoiceProvider(): VoiceInputProvider | null {
  return registeredProvider;
}

export async function getVoiceInputAvailability(): Promise<VoiceInputAvailability> {
  if (!registeredProvider) {
    return {
      available: false,
      reason: 'no_native_stt',
      fallbackHint: DEFAULT_DICTATION_HINT,
    };
  }

  try {
    const ok = await registeredProvider.isAvailable();
    if (!ok) {
      return {
        available: false,
        reason: 'unsupported_platform',
        fallbackHint: DEFAULT_DICTATION_HINT,
      };
    }
    return {
      available: true,
      fallbackHint: DEFAULT_DICTATION_HINT,
    };
  } catch {
    return {
      available: false,
      reason: 'no_native_stt',
      fallbackHint: DEFAULT_DICTATION_HINT,
    };
  }
}
