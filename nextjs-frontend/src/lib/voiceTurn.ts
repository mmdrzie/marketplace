'use client';

/**
 * Single mutable turn buffer for the user-side voice input.
 *
 * This replaces the separate `turnPrefixRef`, `instanceFinalRef`,
 * `turnInterimRef`, `seedRangeRef`, `turnSubmittedRef` and `resultBaseRef`
 * stores. Every consumer (UI preview, final assembly, submission) reads the
 * same object, so interim text can never become a second source of truth.
 */

export interface SeedRange {
  /** First result index that belongs to the interruption seed. */
  start: number;
  /** Exclusive end result index of the interruption seed. */
  end: number;
}

export function normalizeTranscript(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function joinTranscript(base: string, extra: string): string {
  const a = base.trim();
  const b = extra.trim();
  if (!a) return b;
  if (!b) return a;
  if (b.startsWith(a)) return b;
  if (a.endsWith(b)) return a;
  return `${a} ${b}`;
}

/** Join two cumulative recognition results without dropping repeated words. */
export function appendResult(base: string, extra: string): string {
  const a = base.trim();
  const b = extra.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

function join(parts: string[]): string {
  return normalizeTranscript(parts.filter((part) => part.trim().length > 0).join(' '));
}

export class VoiceTurn {
  /** Text carried from a recogniser instance that ended mid-turn. */
  seed = '';
  /** Cumulative final text of the current recogniser instance. */
  finals = '';
  /** Current interim text; display only, never submitted. */
  interim = '';
  /** Result range occupied by the interruption seed, for final correction. */
  seedRange: SeedRange | null = null;
  /** Index in the cumulative result array where this turn starts. */
  resultBase = 0;
  /** Set once this utterance has been handed to the AI layer. */
  submitted = false;

  /** Display preview: seed + finals + interim. */
  partialText(): string {
    return join([this.seed, this.finals, this.interim]);
  }

  /** Submitted text: seed + finals. Interim is never included. */
  finalText(): string {
    return join([this.seed, this.finals]);
  }

  reset(resultBase = 0): void {
    this.seed = '';
    this.finals = '';
    this.interim = '';
    this.seedRange = null;
    this.resultBase = resultBase;
    this.submitted = false;
  }

  /** Mark the utterance submitted while keeping a result-base cursor. */
  markSubmitted(resultBase: number): void {
    this.seed = '';
    this.finals = '';
    this.interim = '';
    this.seedRange = null;
    this.resultBase = resultBase;
    this.submitted = true;
  }

  /** Replace the interruption seed with the recogniser's corrected final. */
  replaceSeed(text: string): void {
    const normalized = normalizeTranscript(text);
    if (normalized) this.seed = normalized;
    this.seedRange = null;
  }
}
