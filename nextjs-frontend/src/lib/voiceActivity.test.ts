import { describe, expect, it } from 'vitest';
import {
  createVoiceActivityDetector,
  DEFAULT_VOICE_ACTIVITY,
  type VoiceActivityEvent,
} from './voiceActivity';

/** Feed a level held from `from` to `to` (inclusive) in `stepMs` increments. */
function hold(
  detector: ReturnType<typeof createVoiceActivityDetector>,
  level: number,
  from: number,
  to: number,
  stepMs = 10,
): VoiceActivityEvent[] {
  const events: VoiceActivityEvent[] = [];
  for (let now = from; now <= to; now += stepMs) {
    const event = detector.update(level, now);
    if (event) events.push(event);
  }
  return events;
}

describe('createVoiceActivityDetector', () => {
  it('starts a turn only after the level stays above the threshold for onsetMs', () => {
    const detector = createVoiceActivityDetector({ onsetMs: 80, silenceMs: 100 });
    expect(detector.update(0.2, 0)).toBeNull();
    expect(detector.isSpeaking()).toBe(false);
    expect(detector.update(0.2, 40)).toBeNull();
    expect(detector.isSpeaking()).toBe(false);

    const start = detector.update(0.2, 80);
    expect(start).toEqual({ type: 'speech_start', at: 80 });
    expect(detector.isSpeaking()).toBe(true);
    // Continued speech within one turn emits no extra boundary.
    expect(hold(detector, 0.2, 90, 300)).toEqual([]);
    expect(detector.isSpeaking()).toBe(true);
  });

  it('does not end a turn on a short mid-sentence pause', () => {
    const detector = createVoiceActivityDetector({ onsetMs: 0, silenceMs: 200 });
    detector.update(0.2, 0);
    // A pause well below silenceMs must not split the utterance.
    expect(hold(detector, 0, 10, 150)).toEqual([]);
    expect(detector.isSpeaking()).toBe(true);
    // Voice resumes; the accumulated speech is long enough to be accepted.
    expect(detector.update(0.2, 160)).toBeNull();
    expect(hold(detector, 0.2, 170, 300)).toEqual([]);

    const end = hold(detector, 0, 310, 600);
    expect(end).toHaveLength(1);
    expect(end[0]).toMatchObject({ type: 'speech_end', accepted: true });
    expect(end[0]).toHaveProperty('at');
    expect(
      (end[0] as Extract<VoiceActivityEvent, { type: 'speech_end' }>).durationMs,
    ).toBeGreaterThanOrEqual(250);
    expect(detector.isSpeaking()).toBe(false);
  });

  it('rejects bursts shorter than minSpeechMs without accepting a turn', () => {
    const detector = createVoiceActivityDetector({
      onsetMs: 0,
      silenceMs: 50,
      minSpeechMs: 250,
    });
    detector.update(0.2, 0); // speech_start at 0
    const end = hold(detector, 0, 10, 120);
    expect(end).toHaveLength(1);
    expect(end[0]).toMatchObject({ type: 'speech_end', accepted: false });
    expect((end[0] as Extract<VoiceActivityEvent, { type: 'speech_end' }>).durationMs).toBeLessThan(
      250,
    );
  });

  it('accepts a burst that reaches minSpeechMs and supports repeated turns', () => {
    const detector = createVoiceActivityDetector({
      onsetMs: 0,
      silenceMs: 50,
      minSpeechMs: 100,
    });
    const first = [...hold(detector, 0.2, 0, 150), ...hold(detector, 0, 160, 250)];
    expect(first).toHaveLength(2);
    expect(first[0]).toMatchObject({ type: 'speech_start', at: 0 });
    expect(first[1]).toMatchObject({ type: 'speech_end', accepted: true });

    const second = [...hold(detector, 0.2, 300, 450), ...hold(detector, 0, 460, 550)];
    expect(second).toHaveLength(2);
    expect(second[0]).toMatchObject({ type: 'speech_start', at: 300 });
    expect(second[1]).toMatchObject({ type: 'speech_end', accepted: true });
  });

  it('treats non-finite and sub-threshold levels as silence', () => {
    const detector = createVoiceActivityDetector({ onsetMs: 0, silenceMs: 50 });
    expect(detector.update(Number.NaN, 0)).toBeNull();
    expect(detector.update(Number.POSITIVE_INFINITY, 10)).toBeNull();
    expect(detector.update(DEFAULT_VOICE_ACTIVITY.speechThreshold / 2, 20)).toBeNull();
    expect(detector.isSpeaking()).toBe(false);
  });

  it('configure merges new tuning and clamps thresholds without losing state', () => {
    const detector = createVoiceActivityDetector({ onsetMs: 100, silenceMs: 100 });
    detector.update(0.2, 0);
    detector.update(0.2, 50);
    expect(detector.isSpeaking()).toBe(false);

    detector.configure({ onsetMs: 40 });
    expect(detector.update(0.2, 90)).toMatchObject({ type: 'speech_start' });

    detector.configure({ speechThreshold: 5 });
    expect(detector.update(0.2, 100)).toBeNull(); // now clamped to 1: treated as silence
    detector.configure({ speechThreshold: -1 });
    expect(detector.update(0.2, 110)).toBeNull(); // clamped to 0: stays in speech
    detector.configure({ speechThreshold: 0.05, silenceMs: 0 });
    expect(detector.update(0.2, 120)).toBeNull(); // loud again
    expect(detector.update(0, 121)).toMatchObject({ type: 'speech_end' });
  });

  it('reset forgets an in-progress utterance', () => {
    const detector = createVoiceActivityDetector({ onsetMs: 0, silenceMs: 50 });
    detector.update(0.2, 0);
    expect(detector.isSpeaking()).toBe(true);
    detector.reset();
    expect(detector.isSpeaking()).toBe(false);
    expect(detector.update(0, 1000)).toBeNull();
    expect(detector.update(0.2, 1010)).toMatchObject({ type: 'speech_start', at: 1010 });
  });
});
