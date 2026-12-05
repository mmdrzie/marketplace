'use client';

/**
 * The only owner of the end-of-utterance timer.
 *
 * VAD, recogniser `onspeechend`, final results, `onend`, and seeded
 * interruption watchdogs all call `request()`. Only one timer exists, only one
 * request wins, and the callback always carries the utterance id so stale
 * timers cannot finalize a newer turn.
 */

export type EndpointReason =
  | 'vad-end'
  | 'recognizer-end'
  | 'final-result'
  | 'onend'
  | 'seed-watchdog';

export interface EndpointRequest {
  utteranceId: number;
  reason: EndpointReason;
  delayMs: number;
  priority: number;
}

export interface EndpointArbiterOptions {
  now?: () => number;
  onFire: (request: EndpointRequest) => void;
}

export interface EndpointArbiter {
  /** Ask for finalization; higher priority replaces lower priority. */
  request(request: EndpointRequest): void;
  /** Cancel the pending request (all utterances or one specific id). */
  cancel(utteranceId?: number): void;
  /** Current request, primarily for diagnostics/tests. */
  current(): EndpointRequest | null;
  /** Time remaining in ms, or null when no timer is pending. */
  remaining(): number | null;
}

export const ENDPOINT_PRIORITY: Record<EndpointReason, number> = {
  'seed-watchdog': 10,
  'final-result': 20,
  'recognizer-end': 30,
  'vad-end': 40,
  onend: 50,
};

export function createEndpointArbiter(
  options: EndpointArbiterOptions,
): EndpointArbiter {
  const now =
    options.now ??
    (() => (typeof performance === 'undefined' ? Date.now() : performance.now()));
  let active: EndpointRequest | null = null;
  let dueAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const cancel = (utteranceId?: number): void => {
    if (utteranceId !== undefined && active?.utteranceId !== utteranceId) return;
    clearTimer();
    active = null;
    dueAt = 0;
  };

  const arm = (): void => {
    if (!active) return;
    const wait = Math.max(0, dueAt - now());
    timer = setTimeout(() => {
      timer = null;
      const fired = active;
      active = null;
      dueAt = 0;
      if (fired) options.onFire(fired);
    }, wait);
  };

  return {
    request(next): void {
      if (active && next.priority < active.priority) return;
      // Equal/higher priority replaces. A shorter delay never silently wins
      // over a lower priority request; priority is the explicit contract.
      clearTimer();
      active = { ...next };
      dueAt = now() + Math.max(0, next.delayMs);
      arm();
    },
    cancel,
    current: () => active,
    remaining: () => (active ? Math.max(0, dueAt - now()) : null),
  };
}
