import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useVoiceSession, shouldDeferMicCapture } from './useVoiceSession';

class MockRecognition {
  static instances: MockRecognition[] = [];
  static throwOnStart = false;
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  onstart: (() => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  onspeechend: (() => void) | null = null;
  onaudioend: (() => void) | null = null;
  start = vi.fn(() => {
    if (MockRecognition.throwOnStart) throw new Error('InvalidStateError');
  });
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    MockRecognition.instances.push(this);
  }

  emit(text: string, isFinal: boolean) {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal, 0: { transcript: text } }],
    });
  }

  emitMany(items: { text: string; final: boolean }[]) {
    this.onresult?.({
      resultIndex: 0,
      results: items.map((item) => ({
        isFinal: item.final,
        0: { transcript: item.text },
      })),
    });
  }
}

class MockUtterance {
  static instances: MockUtterance[] = [];
  lang = '';
  onboundary: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(public text: string) {
    MockUtterance.instances.push(this);
  }
}

function setWindowProp(name: string, value: unknown) {
  Object.defineProperty(window, name, { value, configurable: true, writable: true });
}

const desktopUserAgent = navigator.userAgent;
const androidUserAgent =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

function setUserAgent(value: string) {
  Object.defineProperty(navigator, 'userAgent', { value, configurable: true });
}

function setSecureContext(value: boolean) {
  Object.defineProperty(window, 'isSecureContext', {
    value,
    configurable: true,
  });
}

let getUserMedia: ReturnType<typeof vi.fn>;
let track: { stop: ReturnType<typeof vi.fn> };
let sampleValue: number;
let analyser: {
  fftSize: number;
  getByteTimeDomainData: ReturnType<typeof vi.fn>;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
};
let context: {
  state: string;
  createMediaStreamSource: ReturnType<typeof vi.fn>;
  createAnalyser: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};
let synthesis: { speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> };
let frameQueue: Map<number, FrameRequestCallback>;

function tick() {
  const callbacks = [...frameQueue.values()];
  frameQueue.clear();
  for (const callback of callbacks) callback(0);
}

describe('useVoiceSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    MockRecognition.instances.length = 0;
    MockRecognition.throwOnStart = false;
    setUserAgent(desktopUserAgent);
    setSecureContext(true);
    MockUtterance.instances.length = 0;
    sampleValue = 128; // silence
    track = { stop: vi.fn() };
    getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [track] });
    analyser = {
      fftSize: 1024,
      getByteTimeDomainData: vi.fn((array: Uint8Array) => array.fill(sampleValue)),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    context = {
      state: 'running',
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createAnalyser: vi.fn(() => analyser),
      resume: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    };
    synthesis = { speak: vi.fn(), cancel: vi.fn() };

    setWindowProp('SpeechRecognition', MockRecognition);
    // Must be constructible: the hook calls `new AudioContext()`.
    setWindowProp('AudioContext', vi.fn(function AudioContextMock() { return context; }));
    setWindowProp('SpeechSynthesisUtterance', MockUtterance);
    setWindowProp('speechSynthesis', synthesis);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
      writable: true,
    });

    frameQueue = new Map();
    let id = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      const nextId = ++id;
      frameQueue.set(nextId, callback);
      return nextId;
    });
    vi.stubGlobal('cancelAnimationFrame', (frameId: number) => {
      frameQueue.delete(frameId);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setUserAgent(desktopUserAgent);
    Reflect.deleteProperty(window, 'SpeechRecognition');
    Reflect.deleteProperty(window, 'webkitSpeechRecognition');
    Reflect.deleteProperty(window, 'AudioContext');
    Reflect.deleteProperty(window, 'webkitAudioContext');
    Reflect.deleteProperty(window, 'SpeechSynthesisUtterance');
    Reflect.deleteProperty(window, 'speechSynthesis');
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('speaks answers without a recogniser but never opens the microphone', async () => {
    Reflect.deleteProperty(window, 'SpeechRecognition');
    const onTranscript = vi.fn();
    const { result } = renderHook(() => useVoiceSession({ onTranscript }));
    await act(async () => {});

    expect(result.current.supported).toBe(false);
    expect(result.current.status).toBe('unsupported');
    await act(async () => {
      await result.current.start();
    });
    expect(MockRecognition.instances).toHaveLength(0);
    expect(getUserMedia).not.toHaveBeenCalled();

    act(() => {
      result.current.speak('سلام');
    });
    expect(synthesis.speak).toHaveBeenCalledTimes(1);
    expect(MockUtterance.instances.at(-1)?.lang).toBe('fa-IR');
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(result.current.status).toBe('speaking');

    act(() => {
      result.current.cancelSpeech();
    });
    expect(synthesis.cancel).toHaveBeenCalled();
    expect(result.current.status).toBe('interrupted');
  });

  it('explains that voice requires HTTPS on a non-secure page', async () => {
    setSecureContext(false);
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn() }),
    );
    await act(async () => {});

    expect(result.current.supported).toBe(false);
    expect(result.current.status).toBe('unsupported');
    expect(result.current.error?.code).toBe('insecure-context');
  });

  it('starts fa-IR recognition with a real microphone level meter', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    expect(result.current.supported).toBe(true);
    expect(result.current.status).toBe('idle');

    await act(async () => {
      await result.current.start();
    });

    const recognition = MockRecognition.instances[0];
    expect(recognition.lang).toBe('fa-IR');
    expect(recognition.interimResults).toBe(true);
    expect(recognition.maxAlternatives).toBe(1);
    expect(recognition.start).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    expect(analyser.fftSize).toBe(1024);
    expect(result.current.status).toBe('listening');
    expect(frameQueue.size).toBe(1);

    sampleValue = 255;
    act(() => tick());
    expect(result.current.level).toBe(1);

    sampleValue = 128;
    act(() => tick());
    expect(result.current.level).toBe(0);
  });

  it('marks interim results as transcribing and delivers only final transcripts', async () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => recognition.emit('در حال', false));
    expect(result.current.status).toBe('transcribing');
    expect(onTranscript).not.toHaveBeenCalled();

    act(() => recognition.emit('سلام دنیا', true));
    // The final result is held until the VAD confirms the end of the turn.
    expect(onTranscript).not.toHaveBeenCalled();

    sampleValue = 255;
    act(() => tick());
    sampleValue = 128;
    act(() => tick());

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('سلام دنیا');
    expect(result.current.status).toBe('idle');
    expect(track.stop).toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);
  });

  it('maps recognition errors to error or unsupported', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => recognition.onerror?.({ error: 'network' }));
    expect(result.current.status).toBe('error');

    await act(async () => {
      await result.current.start();
    });
    const second = MockRecognition.instances[1];
    act(() => second.onerror?.({ error: 'not-allowed' }));
    expect(result.current.status).toBe('unsupported');
  });

  it('stop() stops recognition and releases the microphone', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => result.current.stop());
    expect(recognition.stop).toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);
    expect(result.current.status).toBe('idle');
  });

  it('speaks fa-IR text and pulses the level on word boundaries', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});

    act(() => result.current.speak('پاسخ دستیار'));
    expect(result.current.status).toBe('speaking');
    const utterance = MockUtterance.instances[0];
    expect(utterance.text).toBe('پاسخ دستیار');
    expect(utterance.lang).toBe('fa-IR');
    expect(synthesis.speak).toHaveBeenCalledWith(utterance);
    await act(async () => {});

    act(() => utterance.onboundary?.());
    expect(result.current.level).toBeGreaterThan(0);

    act(() => utterance.onend?.());
    expect(result.current.status).toBe('idle');
    expect(track.stop).toHaveBeenCalled();
  });

  it('cancelSpeech() interrupts synthesis and stops level monitoring', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    act(() => result.current.speak('پاسخ'));
    await act(async () => {});
    expect(frameQueue.size).toBe(1);

    act(() => result.current.cancelSpeech());
    expect(synthesis.cancel).toHaveBeenCalled();
    expect(result.current.status).toBe('interrupted');
    expect(frameQueue.size).toBe(0);
  });

  it('barges in only after recognised words confirm a VAD candidate', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onUserSpeech = vi.fn();
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;

    // Energy alone is only a candidate: no interruption yet.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    sampleValue = 255;
    act(() => tick());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });
    act(() => tick());
    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalledTimes(cancelsAfterSpeak);

    // The recogniser returns real words: the candidate is confirmed.
    act(() => recognition.emit('بس کن', true));
    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(synthesis.cancel.mock.calls.length).toBeGreaterThan(cancelsAfterSpeak);
    // The live call re-arms recognition immediately after the interruption.
    expect(result.current.status).toBe('listening');
  });

  it('restores playback when a barge-in candidate is never confirmed', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    sampleValue = 255;
    act(() => tick());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });
    act(() => tick());

    // No word evidence arrives; the bounded window expires without a cancel.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalledTimes(cancelsAfterSpeak);
    expect(result.current.status).toBe('speaking');
  });

  it('ignores the assistant\'s own echo as barge-in evidence', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('قیمت این آگهی چقدر است'));
    await act(async () => {});
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    sampleValue = 255;
    act(() => tick());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });
    act(() => tick());

    act(() => recognition.emit('قیمت این آگهی چقدر است', false));
    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalledTimes(cancelsAfterSpeak);
  });

  it('does not let playback echo seed the next turn', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('سلام دوست من'));
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    // The recogniser hears the speaker output while the assistant talks.
    act(() => recognition.emit('سلام دوست من', true));
    act(() => MockUtterance.instances[0].onend?.());
    await act(async () => {});

    // Playback end replaces the recogniser that heard the answer: its array
    // (and any late callback from it) can no longer seed a user turn.
    expect(MockRecognition.instances.length).toBe(2);
    const nextRecognition = MockRecognition.instances[1];
    act(() => recognition.emit('سلام دوست من', true));
    expect(onTranscript).not.toHaveBeenCalled();

    // The next real utterance is submitted cleanly, without the echo prefix.
    sampleValue = 255;
    act(() => tick());
    act(() => nextRecognition.emit('پیام تازه', true));
    sampleValue = 128;
    act(() => tick());

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('پیام تازه');
  });

  it('does not interrupt Android playback from onspeechstart alone', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    setUserAgent(androidUserAgent);
    const onUserSpeech = vi.fn();
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    act(() => recognition.onspeechstart?.());
    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalledTimes(cancelsAfterSpeak);

    // Word evidence confirms the candidate and seeds a fresh user turn.
    act(() => recognition.emitMany([{ text: 'قطع کن', final: false }]));
    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(synthesis.cancel.mock.calls.length).toBeGreaterThan(cancelsAfterSpeak);
    expect(result.current.status).toBe('listening');
    // The seed is not submitted on its own; the full sentence is collected.
    expect(onTranscript).not.toHaveBeenCalled();

    // The rest of the sentence arrives as a new cumulative result.
    act(() =>
      recognition.emitMany([
        { text: 'قطع کن', final: false },
        { text: 'لطفا', final: true },
      ]),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('قطع کن لطفا');
  });

  it('keeps an Android barge-in candidate alive for late recogniser words', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    setUserAgent(androidUserAgent);
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    act(() => recognition.onspeechstart?.());
    // Longer than the desktop window, shorter than the mobile window.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(result.current.status).toBe('speaking');

    act(() => recognition.emitMany([{ text: 'قیمت چند', final: false }]));
    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('listening');
  });

  it('never submits interim recognition text as a turn', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('در حال گفتن', false));
    sampleValue = 128;
    act(() => tick());
    // Even after the finalize grace expires, interim text is never a turn.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(onTranscript).not.toHaveBeenCalled();
    expect(result.current.status).toBe('listening');

    // A later utterance with a real final result is submitted exactly once.
    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('پیام دوم', true));
    sampleValue = 128;
    act(() => tick());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('پیام دوم');
  });

  it('exposes a progressive interim transcript without submitting it', async () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('سلام', false));
    expect(result.current.partialTranscript).toBe('سلام');
    expect(onTranscript).not.toHaveBeenCalled();

    act(() => recognition.emit('سلام دنیا', true));
    expect(result.current.partialTranscript).toBe('سلام دنیا');
    expect(onTranscript).not.toHaveBeenCalled();

    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('سلام دنیا');
    expect(result.current.partialTranscript).toBe('');
  });

  it('confirms an interruption from words alone when the acoustic VAD misses it', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;

    // No analyser frame and no onspeechstart: words alone nominate.
    act(() => recognition.emit('میخوام بگم', false));
    expect(onUserSpeech).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });
    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(synthesis.cancel.mock.calls.length).toBeGreaterThan(cancelsAfterSpeak);
    expect(result.current.partialTranscript).toBe('میخوام بگم');

    // The rest of the sentence stays in the same turn and is submitted once.
    act(() =>
      recognition.emitMany([
        { text: 'میخوام بگم', final: false },
        { text: 'لطفا', final: true },
      ]),
    );
    expect(result.current.partialTranscript).toBe('میخوام بگم لطفا');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400);
    });
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('میخوام بگم لطفا');
    expect(result.current.partialTranscript).toBe('');
  });

  it('does not nominate a barge-in from the assistant\'s own words', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];
    act(() => result.current.speak('قیمت این آگهی چقدر است'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;

    act(() => recognition.emit('قیمت این آگهی چقدر است', true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalledTimes(cancelsAfterSpeak);
  });

  it('replaces an interim interruption seed with the corrected final array', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    setUserAgent(androidUserAgent);
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    act(() => recognition.onspeechstart?.());
    act(() => recognition.emit('بس', false));
    expect(result.current.partialTranscript).toBe('بس');

    // Same result index, now final and corrected: must replace, not append.
    act(() => recognition.emit('بس کن', true));
    expect(result.current.partialTranscript).toBe('بس کن');
    act(() => recognition.onspeechend?.());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('بس کن');
  });

  it('does not let a previous submitted turn seed a new interruption', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        onUserSpeech,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    // First user turn is submitted normally.
    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('پیام اول', true));
    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).toHaveBeenCalledTimes(1);

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    // A cumulative array still contains the old final; the new speech is
    // appended. Only the appended result may become interruption evidence.
    act(() =>
      recognition.emitMany([
        { text: 'پیام اول', final: true },
        { text: 'بس کن', final: false },
      ]),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });

    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(result.current.partialTranscript).toBe('بس کن');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400);
    });
    expect(onTranscript).toHaveBeenCalledTimes(2);
    expect(onTranscript).toHaveBeenLastCalledWith('بس کن');
  });

  it('finalizes a desktop final even when the VAD never reports speech end', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    // No analyser tick and no onspeechstart: only a final result arrives.
    act(() => recognition.emit('پیام نهایی', true));
    expect(onTranscript).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('پیام نهایی');
  });

  it('joins cumulative final results without merging words', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() =>
      recognition.emitMany([
        { text: 'سلام', final: true },
        { text: 'دنیا', final: true },
      ]),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(onTranscript).toHaveBeenCalledWith('سلام دنیا');
  });

  it('reconciles an interruption seed when the same results become final', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    setUserAgent(androidUserAgent);
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    act(() => recognition.onspeechstart?.());
    act(() => recognition.emit('بس کن', false));
    expect(result.current.partialTranscript).toBe('بس کن');

    // Same seed result is now final, plus a continuation result.
    act(() =>
      recognition.emitMany([
        { text: 'بس کن', final: true },
        { text: 'لطفا', final: true },
      ]),
    );
    expect(result.current.partialTranscript).toBe('بس کن لطفا');
    act(() => recognition.onspeechend?.());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('بس کن لطفا');
  });

  it('interrupts immediately on an explicit stop word', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];
    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;

    // No 350ms grace and no 140ms confirmation for an explicit stop command.
    act(() => recognition.emit('بس', false));
    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(synthesis.cancel.mock.calls.length).toBeGreaterThan(cancelsAfterSpeak);
  });

  it('does not interrupt on a short backchannel acknowledgement', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];
    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;

    act(() => recognition.emit('آره', false));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalledTimes(cancelsAfterSpeak);
  });

  it('shows a repair hint when an accepted speech burst has no final text', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript: vi.fn(),
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    sampleValue = 255;
    act(() => tick());
    sampleValue = 128;
    act(() => tick());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(result.current.inputHint).toBe('متوجه نشدم؛ دوباره بگو.');

    // A second empty utterance escalates to the typed fallback suggestion.
    sampleValue = 255;
    act(() => tick());
    sampleValue = 128;
    act(() => tick());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(result.current.inputHint).toContain('دو بار');
    expect(result.current.inputHint).toContain('بنویس');
  });

  it('waits longer before submitting a final that ends mid-sentence', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => recognition.emit('میخوام بگم که', true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(onTranscript).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(onTranscript).toHaveBeenCalledWith('میخوام بگم که');
  });

  it('merges speech that resumes inside the finalize window', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    sampleValue = 255;
    act(() => tick());
    sampleValue = 128;
    act(() => tick());
    // No text yet: the VAD end schedules a 600ms finalize.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(onTranscript).not.toHaveBeenCalled();

    // Resume inside the window: this must be the same utterance.
    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('پیام کامل', true));
    sampleValue = 128;
    act(() => tick());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('پیام کامل');
  });

  it('does not treat a brief loud click as user barge-in', async () => {
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});

    // A single loud frame (a click, or the assistant's own audio leaking into
    // the mic) must not pass the analyser's speech-onset confirmation.
    const cancelsAfterSpeak = synthesis.cancel.mock.calls.length;
    sampleValue = 255;
    act(() => tick());

    expect(onUserSpeech).not.toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalledTimes(cancelsAfterSpeak);
  });

  it('toggle() starts and stops listening', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});

    act(() => result.current.toggle());
    await act(async () => {});
    expect(result.current.status).toBe('listening');

    act(() => result.current.toggle());
    expect(result.current.status).toBe('idle');
    expect(MockRecognition.instances[0].stop).toHaveBeenCalled();
  });

  it('uses webkitSpeechRecognition when the standard API is absent', async () => {
    Reflect.deleteProperty(window, 'SpeechRecognition');
    setWindowProp('webkitSpeechRecognition', MockRecognition);
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    expect(result.current.supported).toBe(true);

    await act(async () => {
      await result.current.start();
    });
    expect(MockRecognition.instances).toHaveLength(1);
    expect(result.current.status).toBe('listening');
  });

  it('aborts recognition, cancels speech and releases the mic on unmount', async () => {
    const { result, unmount } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];
    expect(frameQueue.size).toBe(1);

    unmount();
    expect(recognition.abort).toHaveBeenCalled();
    expect(recognition.onresult).toBeNull();
    expect(track.stop).toHaveBeenCalled();
    expect(synthesis.cancel).toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);
  });

  it('submits repeated continuous turns without dropping later utterances', async () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('اولین پیام', true));
    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenNthCalledWith(1, 'اولین پیام');
    expect(result.current.status).toBe('listening');
    expect(frameQueue.size).toBe(1);

    // The same live session captures the next utterance: no refresh, no
    // manual restart, and no stale final from the previous turn.
    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('دومین پیام', true));
    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).toHaveBeenCalledTimes(2);
    expect(onTranscript).toHaveBeenNthCalledWith(2, 'دومین پیام');
    expect(result.current.status).toBe('listening');
  });

  it('returns to listening after browser speech completes or fails', async () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    act(() => result.current.speak('پاسخ اول'));
    await act(async () => {});
    expect(result.current.status).toBe('speaking');

    act(() => MockUtterance.instances[0].onend?.());
    await act(async () => {});
    expect(result.current.status).toBe('listening');
    expect(frameQueue.size).toBe(1);

    act(() => result.current.speak('پاسخ دوم'));
    await act(async () => {});
    act(() => MockUtterance.instances[1].onerror?.());
    await act(async () => {});
    expect(result.current.status).toBe('listening');
    expect(frameQueue.size).toBe(1);
  });

  it('reconnects after a deliberate stop without a refresh and releases old audio', async () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const firstRecognition = MockRecognition.instances[0];
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    act(() => result.current.stop());
    expect(firstRecognition.stop).toHaveBeenCalled();
    expect(firstRecognition.onresult).toBeNull();
    expect(track.stop).toHaveBeenCalled();
    expect(context.close).toHaveBeenCalledTimes(1);
    expect(result.current.callState).toBe('paused');

    // An automatic resume must not undo a deliberate disconnect.
    await act(async () => {
      await result.current.resume();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(MockRecognition.instances).toHaveLength(1);

    // The explicit call button re-arms the session and acquires fresh audio.
    act(() => result.current.beginCall());
    await act(async () => {
      await result.current.start();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(MockRecognition.instances).toHaveLength(2);
    expect(MockRecognition.instances[1].start).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('listening');
    expect(frameQueue.size).toBe(1);
  });

  it('reacquires a live track when the microphone ends unexpectedly', async () => {
    const listeners = new Map<string, () => void>();
    const makeTrack = () => ({
      readyState: 'live',
      stop: vi.fn(),
      addEventListener: vi.fn((type: string, cb: () => void) => {
        listeners.set(type, cb);
      }),
      removeEventListener: vi.fn((type: string, cb: () => void) => {
        if (listeners.get(type) === cb) listeners.delete(type);
      }),
    });
    const firstTrack = makeTrack();
    const secondTrack = makeTrack();
    getUserMedia
      .mockResolvedValueOnce({
        getAudioTracks: () => [firstTrack],
        getTracks: () => [firstTrack],
      })
      .mockResolvedValueOnce({
        getAudioTracks: () => [secondTrack],
        getTracks: () => [secondTrack],
      });

    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    expect(listeners.has('ended')).toBe(true);

    await act(async () => {
      listeners.get('ended')?.();
    });
    expect(firstTrack.stop).toHaveBeenCalled();
    expect(firstTrack.removeEventListener).toHaveBeenCalledWith('ended', expect.any(Function));
    // The old handler is detached; the reacquired track installs its own.
    expect(secondTrack.addEventListener).toHaveBeenCalledWith('ended', expect.any(Function));
    expect(listeners.get('ended')).not.toBeUndefined();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('listening');
    expect(frameQueue.size).toBe(1);
  });

  it('surfaces a denied microphone and only retries after an explicit re-arm', async () => {
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
    );
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe('unsupported');
    expect(MockRecognition.instances[0].stop).toHaveBeenCalled();

    // The denial latch prevents a tight automatic retry loop.
    await act(async () => {
      await result.current.start();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    act(() => result.current.beginCall());
    await act(async () => {
      await result.current.start();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('listening');
  });

  it('submits an utterance exactly once despite duplicate and late finals', async () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('یک پیام', true));
    act(() => recognition.emit('یک پیام', true));
    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).toHaveBeenCalledTimes(1);

    // A late final and the recogniser's onend must not re-arm the turn.
    act(() => recognition.emit('یک پیام', true));
    act(() => recognition.onend?.());
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('یک پیام');
    // A completed one-shot turn must not surface a spurious "no speech" error.
    expect(result.current.error).toBeNull();
    expect(result.current.status).toBe('idle');
  });

  it('discards a short cough and still accepts the next real utterance', async () => {
    let now = 0;
    const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 10, minSpeechMs: 100 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    now = 1000;
    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('سرفه', true));
    now = 1010;
    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).not.toHaveBeenCalled();
    expect(result.current.status).toBe('listening');

    // A real utterance spans enough voiced frames to pass minSpeechMs.
    now = 2000;
    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('پیام واقعی', true));
    now = 2050;
    act(() => tick());
    now = 2100;
    act(() => tick());
    now = 2110;
    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('پیام واقعی');
    nowSpy.mockRestore();
  });

  it('classifies Android Chromium as recognition-owned capture', () => {
    expect(shouldDeferMicCapture(androidUserAgent)).toBe(true);
    expect(
      shouldDeferMicCapture(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(false);
    expect(
      shouldDeferMicCapture(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/139.0.0.0 Safari/537.36',
      ),
    ).toBe(false);
  });

  it('starts recognition synchronously from the call activation gesture', async () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() => useVoiceSession({ onTranscript }));
    await act(async () => {});

    act(() => result.current.beginCall());

    // No await between the click and recognition.start(): the gesture is still
    // active when the recogniser is asked to start.
    expect(MockRecognition.instances).toHaveLength(1);
    expect(MockRecognition.instances[0].start).toHaveBeenCalledTimes(1);
    await act(async () => {});
  });

  it('does not start an already running recogniser twice', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      await result.current.start();
    });

    expect(MockRecognition.instances).toHaveLength(1);
    expect(MockRecognition.instances[0].start).toHaveBeenCalledTimes(1);
  });

  it('surfaces a recogniser start failure instead of staying in listening', async () => {
    MockRecognition.throwOnStart = true;
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe('error');
    expect(result.current.recognitionStarted).toBe(false);
    expect(result.current.error?.code).toBe('start-failed');
  });

  it('does not open a competing microphone stream in the Android live-call path', async () => {
    setUserAgent(androidUserAgent);
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});

    expect(MockRecognition.instances).toHaveLength(1);
    const recognition = MockRecognition.instances[0];
    expect(recognition.lang).toBe('fa-IR');
    expect(recognition.start).toHaveBeenCalledTimes(1);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(result.current.status).toBe('listening');
    expect(result.current.recognitionStarted).toBe(false);

    act(() => {
      recognition.onstart?.();
      recognition.onaudiostart?.();
    });
    expect(result.current.recognitionStarted).toBe(true);

    act(() => recognition.onspeechstart?.());
    expect(result.current.status).toBe('transcribing');
    act(() => recognition.emit('سلام', false));
    expect(result.current.partialTranscript).toBe('سلام');
    act(() => recognition.onspeechend?.());
    act(() => recognition.emit('سلام دنیا', true));

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('سلام دنیا');
    expect(result.current.partialTranscript).toBe('');
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('waits for a late mobile final instead of submitting interim text', async () => {
    vi.useFakeTimers();
    setUserAgent(androidUserAgent);
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];

    act(() => {
      recognition.onstart?.();
      recognition.onspeechstart?.();
    });
    act(() => recognition.emit('در حال', false));
    act(() => recognition.onspeechend?.());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(onTranscript).not.toHaveBeenCalled();

    act(() => recognition.emit('سلام دنیا', true));
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('سلام دنیا');
  });

  it('submits exactly one turn when onspeechend, onresult and onend all fire', async () => {
    vi.useFakeTimers();
    setUserAgent(androidUserAgent);
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];

    act(() => {
      recognition.onstart?.();
      recognition.onspeechstart?.();
    });
    act(() => recognition.emit('یک پیام', true));
    act(() => recognition.onspeechend?.());
    act(() => recognition.onend?.());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('یک پیام');
  });

  it('bounds automatic restarts when recognition ends without ever starting', async () => {
    vi.useFakeTimers();
    setUserAgent(androidUserAgent);
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const recognition = MockRecognition.instances[attempt];
      expect(recognition).toBeDefined();
      act(() => recognition.onend?.());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
    }

    expect(result.current.error?.code).toBe('recognition-ended');
    expect(result.current.status).toBe('error');
    expect(MockRecognition.instances).toHaveLength(5);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(MockRecognition.instances).toHaveLength(5);
  });

  it('maps no-speech, aborted and permission failures to actionable errors', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    act(() => MockRecognition.instances[0].onerror?.({ error: 'no-speech' }));
    expect(result.current.status).toBe('error');
    expect(result.current.error?.code).toBe('no-speech');

    await act(async () => {
      await result.current.start();
    });
    act(() => MockRecognition.instances[1].onerror?.({ error: 'aborted' }));
    expect(result.current.status).toBe('error');
    expect(result.current.error?.code).toBe('recognition-ended');

    await act(async () => {
      await result.current.start();
    });
    act(() => MockRecognition.instances[2].onerror?.({ error: 'not-allowed' }));
    expect(result.current.status).toBe('unsupported');
    expect(result.current.error?.code).toBe('permission-denied');
  });

  it('surfaces audio-capture failures instead of pretending to listen', async () => {
    const { result } = renderHook(() => useVoiceSession({ onTranscript: vi.fn() }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    act(() => MockRecognition.instances[0].onerror?.({ error: 'audio-capture' }));
    expect(result.current.status).toBe('error');
    expect(result.current.error?.code).toBe('mic-unavailable');
    expect(result.current.recognitionStarted).toBe(false);
    expect(track.stop).toHaveBeenCalled();
  });

  it('restarts a recogniser that ends during playback', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});
    expect(MockRecognition.instances).toHaveLength(1);

    act(() => MockRecognition.instances[0].onend?.());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    // A recogniser that died during playback is reopened instead of leaving
    // the call with no active capture.
    expect(MockRecognition.instances).toHaveLength(2);
    expect(MockRecognition.instances[1].start).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('speaking');
  });

  it('accepts a new utterance that overlaps the assistant\'s last answer', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        continuous: true,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    act(() => result.current.speak('قیمت این آگهی چقدر است'));
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    act(() => MockUtterance.instances[0].onend?.());
    await act(async () => {});

    const nextRecognition = MockRecognition.instances[1];
    sampleValue = 255;
    act(() => tick());
    act(() => nextRecognition.emit('این آگهی چند', true));
    sampleValue = 128;
    act(() => tick());

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('این آگهی چند');
  });

  it('does not seed pre-interruption assistant echo into the interrupting turn', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    setUserAgent(androidUserAgent);
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, continuous: true }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];
    const echo = { text: 'قیمت این آگهی چقدر است', final: true };

    act(() => result.current.speak('قیمت این آگهی چقدر است'));
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    // The assistant's own words are recognised before the interruption.
    act(() => recognition.emitMany([echo]));
    act(() => recognition.onspeechstart?.());
    act(() =>
      recognition.emitMany([echo, { text: 'بس کن', final: false }]),
    );
    expect(onTranscript).not.toHaveBeenCalled();

    // The rest of the user's sentence is captured; the echo stays out.
    act(() =>
      recognition.emitMany([
        echo,
        { text: 'بس کن', final: false },
        { text: 'لطفا', final: true },
      ]),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('بس کن لطفا');
  });

  it('accepts a final result that arrives after the VAD end within the grace period', async () => {
    // Keep our manual requestAnimationFrame stub: only timers and the clock
    // are faked so the VAD ticks stay deterministic.
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        detection: { onsetMs: 0, silenceMs: 0, minSpeechMs: 0 },
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    sampleValue = 255;
    act(() => tick());
    act(() => recognition.emit('سلام', false));
    sampleValue = 128;
    act(() => tick());
    expect(onTranscript).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(onTranscript).not.toHaveBeenCalled();

    act(() => recognition.emit('سلام دنیا', true));
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('سلام دنیا');
  });
});
