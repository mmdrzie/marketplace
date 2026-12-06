'use client';

/**
 * Client boundary for the free server-side Vosk transcription.
 *
 * The browser sends a short 16 kHz mono WAV clip; the backend proxies it to
 * the local Vosk service. No audio is sent to a third party.
 */

export interface VoiceApiError extends Error {
  code?: string;
  status?: number;
}

function apiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL || '';
}

export async function transcribeVoice(
  blob: Blob,
  signal?: AbortSignal,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${apiBase()}/api/v1/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      credentials: 'include',
      body: blob,
      signal,
    });
  } catch (error) {
    const failure = new Error('STT_NETWORK') as VoiceApiError;
    failure.code = 'STT_NETWORK';
    failure.cause = error;
    throw failure;
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // non-JSON error body
  }

  if (!response.ok) {
    const obj = payload as
      | { error?: { code?: string; message?: string } }
      | null;
    const failure = new Error(
      obj?.error?.message || 'STT_UNAVAILABLE',
    ) as VoiceApiError;
    failure.code = obj?.error?.code || 'STT_UNAVAILABLE';
    failure.status = response.status;
    throw failure;
  }

  const data = payload as { data?: { text?: unknown } } | null;
  const text = typeof data?.data?.text === 'string' ? data.data.text.trim() : '';
  if (!text) {
    const failure = new Error('STT_EMPTY') as VoiceApiError;
    failure.code = 'STT_EMPTY';
    throw failure;
  }
  return text;
}
