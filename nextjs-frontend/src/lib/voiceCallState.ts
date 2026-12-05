'use client';

/** Explicit, deterministic state model for a Live Voice Call session. */

export type VoiceCallState =
  | 'idle'
  | 'preparing'
  | 'listening'
  | 'user_speaking'
  | 'processing'
  | 'assistant_speaking'
  | 'interrupted'
  | 'paused'
  | 'error'
  | 'ended';

const ALLOWED: Record<VoiceCallState, readonly VoiceCallState[]> = {
  idle: ['preparing', 'listening', 'error', 'ended'],
  preparing: ['listening', 'error', 'paused', 'ended'],
  listening: ['user_speaking', 'processing', 'assistant_speaking', 'paused', 'error', 'ended'],
  user_speaking: ['processing', 'listening', 'paused', 'error', 'ended'],
  processing: [
    'assistant_speaking',
    'user_speaking',
    'listening',
    'interrupted',
    'paused',
    'error',
    'ended',
  ],
  assistant_speaking: [
    'listening',
    'user_speaking',
    'interrupted',
    'paused',
    'error',
    'ended',
  ],
  interrupted: ['listening', 'user_speaking', 'processing', 'paused', 'ended'],
  paused: ['preparing', 'listening', 'idle', 'ended'],
  error: ['listening', 'idle', 'paused', 'ended'],
  ended: ['preparing', 'listening', 'idle'],
};

export function canTransition(from: VoiceCallState, to: VoiceCallState): boolean {
  return from === to || ALLOWED[from].includes(to);
}

/** Maps the existing voice status union onto the consolidated call state. */
export function callStateForVoiceStatus(
  status: string,
  manualStop: boolean,
): VoiceCallState | null {
  if (manualStop && status === 'idle') return 'paused';
  switch (status) {
    case 'listening':
      return 'listening';
    case 'transcribing':
      return 'user_speaking';
    case 'speaking':
      return 'assistant_speaking';
    case 'interrupted':
      return 'interrupted';
    case 'error':
    case 'unsupported':
      return 'error';
    case 'idle':
      return 'idle';
    default:
      return null;
  }
}
