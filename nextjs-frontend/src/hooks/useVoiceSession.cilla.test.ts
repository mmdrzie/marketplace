import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { CillaStatus, CillaTtsEngine, CillaTtsHandlers } from '@/lib/cillaTts';
import { useVoiceSession } from './useVoiceSession';

class MockRecognition {
  static instances: MockRecognition[] = [];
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
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    MockRecognition.instances.push(this);
  }

  emit(text: string) {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: text } }],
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

class FakeCillaEngine implements CillaTtsEngine {
  handlers: CillaTtsHandlers = {};
  unlock = vi.fn();
  load = vi.fn().mockResolvedValue(undefined);
  ready = vi.fn().mockReturnValue(true);
  speak = vi.fn();
  setVoice = vi.fn();
  getVoice = vi.fn().mockReturnValue('parisa');
  cancel = vi.fn();
  setGain = vi.fn();
  dispose = vi.fn();
  setHandlers = vi.fn((handlers: CillaTtsHandlers) => {
    this.handlers = handlers;
  });

  status(next: CillaStatus): void {
    this.handlers.onStatus?.(next);
  }

  progress(percent: number): void {
    this.handlers.onProgress?.({
      percent,
      loaded: percent,
      total: 100,
      file: 'weights',
      cached: false,
    });
  }

  end(): void {
    this.handlers.onEnd?.();
  }
}

function setWindowProp(name: string, value: unknown): void {
  Object.defineProperty(window, name, { value, configurable: true, writable: true });
}

const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

function mockPerformanceNow(): { set(value: number): void } {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  return {
    set(value: number) {
      now = value;
    },
  };
}

describe('useVoiceSession with the local Cilla engine', () => {
  let engine: FakeCillaEngine;
  let getUserMedia: ReturnType<typeof vi.fn>;
  let synthesis: { speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    MockRecognition.instances.length = 0;
    MockUtterance.instances.length = 0;
    engine = new FakeCillaEngine();
    getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] });
    const context = {
      state: 'running',
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createAnalyser: vi.fn(() => ({
        fftSize: 1024,
        getByteTimeDomainData: vi.fn((array: Uint8Array) => array.fill(128)),
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      resume: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    };
    synthesis = { speak: vi.fn(), cancel: vi.fn() };

    setWindowProp('SpeechRecognition', MockRecognition);
    setWindowProp(
      'AudioContext',
      vi.fn(function AudioContextMock() {
        return context;
      }),
    );
    setWindowProp('SpeechSynthesisUtterance', MockUtterance);
    setWindowProp('speechSynthesis', synthesis);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
      writable: true,
    });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const name of [
      'SpeechRecognition',
      'AudioContext',
      'SpeechSynthesisUtterance',
      'speechSynthesis',
    ]) {
      Reflect.deleteProperty(window, name);
    }
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('exposes first-run preparation progress and clears it when ready', async () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );
    await act(async () => {});

    act(() => engine.status('loading'));
    expect(result.current.cillaStatus).toBe('loading');
    act(() => engine.progress(37));
    expect(result.current.cillaProgress?.percent).toBe(37);

    act(() => engine.status('ready'));
    expect(result.current.cillaStatus).toBe('ready');
    expect(result.current.cillaProgress).toBeNull();
  });

  it('unlocks audio and starts loading the model synchronously on activation', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );
    act(() => result.current.prepareSpeech());

    expect(engine.unlock).toHaveBeenCalledTimes(1);
    expect(engine.load).toHaveBeenCalledTimes(1);
  });

  it('routes finalized answer text to Cilla and never to Web Speech', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );

    act(() => result.current.speak('قیمت ۲۵۰ هزار تومان است.'));

    expect(engine.speak).toHaveBeenCalledWith('قیمت ۲۵۰ هزار تومان است.', 'parisa');
    expect(synthesis.speak).not.toHaveBeenCalled();
    expect(result.current.status).toBe('speaking');
  });

  it('formats only the text handed to Cilla, including streaming pieces', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );

    act(() => result.current.speak('می‌توانم به شما کمک کنم.'));
    expect(engine.speak).toHaveBeenCalledWith(
      'می‌تونم بهتون کمک کنم.',
      'parisa',
    );

    act(() => result.current.speak('می‌توانم کمکت کنم', true, false));
    act(() => result.current.speak('سوال دیگری داری؟', true, true));
    expect(engine.speak).toHaveBeenNthCalledWith(
      2,
      'می‌تونم کمکت کنم',
      'parisa',
    );
    expect(engine.speak).toHaveBeenNthCalledWith(
      3,
      'سوال دیگری داری؟',
      'parisa',
    );
  });

  it('does not speak anything for recognition results or user messages', () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript, cilla: true, cillaEngine: engine, continuous: true }),
    );
    act(() => {
      void result.current.start();
    });
    const recognition = MockRecognition.instances[0];
    act(() => recognition.emit('پیام کاربر'));
    expect(onTranscript).not.toHaveBeenCalled();
    // The recogniser ending after speech finalises the pending turn once.
    act(() => recognition.onend?.());

    expect(onTranscript).toHaveBeenCalledWith('پیام کاربر');
    expect(engine.speak).not.toHaveBeenCalled();
    expect(synthesis.speak).not.toHaveBeenCalled();
  });

  it('cancels local speech on stop and on barge-in', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine, continuous: true }),
    );

    act(() => result.current.speak('پاسخ طولانی'));
    // speak() itself clears any previous utterance, then the explicit
    // barge-in cancels the active one.
    expect(engine.cancel).toHaveBeenCalledTimes(1);
    act(() => result.current.cancelSpeech());
    expect(engine.cancel).toHaveBeenCalledTimes(2);

    act(() => result.current.stop());
    expect(engine.cancel).toHaveBeenCalledTimes(3);
    expect(result.current.status).toBe('idle');
  });

  it('restores the continuous call when the local engine finishes', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine, continuous: true }),
    );

    act(() => result.current.speak('پاسخ'));
    act(() => engine.end());

    expect(result.current.status).not.toBe('speaking');
    expect(MockRecognition.instances.length).toBeGreaterThan(0);
  });

  it('falls back to browser synthesis when the local engine reports an error', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );
    act(() => engine.status('error'));

    act(() => result.current.speak('پاسخ'));

    expect(engine.speak).not.toHaveBeenCalled();
    expect(synthesis.speak).toHaveBeenCalledTimes(1);
    // The browser fallback is intentionally untouched by the formatter.
    expect(MockUtterance.instances[0].text).toBe('پاسخ');
  });

  it('forwards voice selection to the engine and applies it to the next answer', () => {
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript: vi.fn(),
        cilla: true,
        cillaEngine: engine,
        voice: 'parisa',
      }),
    );

    act(() => result.current.setVoice('voice1'));
    expect(engine.setVoice).toHaveBeenCalledWith('voice1');

    act(() => result.current.speak('پاسخ'));
    expect(engine.speak).toHaveBeenCalledWith('پاسخ.', 'voice1');
  });

  it('interrupts playback without stopping recognition or the microphone', async () => {
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript: vi.fn(),
        onUserSpeech,
        cilla: true,
        cillaEngine: engine,
        continuous: true,
      }),
    );

    await act(async () => {
      await result.current.start();
    });
    expect(MockRecognition.instances[0].onresult).not.toBeNull();
    act(() => result.current.speak('پاسخ طولانی'));
    expect(MockRecognition.instances[0].onresult).not.toBeNull();
    const stopsBeforeInterrupt = MockRecognition.instances[0].stop.mock.calls.length;
    await act(async () => {
      result.current.interrupt();
    });

    expect(engine.cancel).toHaveBeenCalled();
    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(MockRecognition.instances[0].stop).toHaveBeenCalledTimes(stopsBeforeInterrupt);
    // Recognition handlers are still attached: the interrupt did not kill the mic.
    expect(MockRecognition.instances[0].onresult).not.toBeNull();
    await act(async () => {
      await result.current.resume();
    });
    expect(result.current.status).toBe('listening');
  });

  it('does not let recogniser echo interrupt playback on desktop', async () => {
    const clock = mockPerformanceNow();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    engine.cancel.mockClear();
    clock.set(500);
    act(() => engine.handlers.onSpeakingChange?.(true));
    clock.set(2000);
    act(() => recognition.onspeechstart?.());

    // The echo-cancelled analyser owns barge-in on desktop; the recogniser
    // hearing the speaker output must not cancel the utterance.
    expect(engine.cancel).not.toHaveBeenCalled();
  });

  it('anchors Android recogniser barge-in to actual playback start', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ANDROID_CHROME_UA);
    const clock = mockPerformanceNow();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine, continuous: true }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => result.current.speak('پاسخ طولانی'));
    engine.cancel.mockClear();
    // Audio only becomes audible at 500 ms; the 350 ms grace must start here,
    // not when the text was queued at 0 ms.
    clock.set(500);
    act(() => engine.handlers.onSpeakingChange?.(true));
    clock.set(700);
    act(() => recognition.onspeechstart?.());
    expect(engine.cancel).not.toHaveBeenCalled();

    // `onspeechstart` is only a candidate: recognised words confirm it.
    clock.set(900);
    act(() => recognition.onspeechstart?.());
    expect(engine.cancel).not.toHaveBeenCalled();
    act(() => recognition.emit('قطع کن'));
    expect(engine.cancel).toHaveBeenCalledTimes(1);
  });

  it('restores gain and keeps recognition alive when a ducked candidate times out', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ANDROID_CHROME_UA);
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript: vi.fn(),
        cilla: true,
        cillaEngine: engine,
        continuous: true,
      }),
    );
    await act(async () => {});
    act(() => result.current.beginCall());
    await act(async () => {});
    const recognition = MockRecognition.instances[0];
    act(() => {
      recognition.onstart?.();
      recognition.onaudiostart?.();
    });

    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    act(() => recognition.onspeechstart?.());
    expect(engine.setGain).toHaveBeenCalledWith(0.35, 120);
    expect(result.current.status).toBe('speaking');

    // No recognised words arrive: the bounded mobile window (2200ms) must
    // restore playback and must not disable the recogniser.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2300);
    });
    expect(engine.setGain).toHaveBeenLastCalledWith(1, 120);
    expect(result.current.status).toBe('speaking');
    expect(recognition.onresult).not.toBeNull();
  });

  it('strips markdown, code and URLs from spoken text only', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );

    act(() =>
      result.current.speak(
        '## قیمت\n**این آگهی** ۲۵۰ میلیون است.\n\nhttps://example.com/a\nکد `npm run dev` را اجرا کن',
      ),
    );

    expect(engine.speak).toHaveBeenCalledTimes(1);
    const spoken = (engine.speak.mock.calls[0] as [string])[0];
    expect(spoken).toContain('قیمت');
    expect(spoken).toContain('این آگهی ۲۵۰ میلیون است.');
    expect(spoken).not.toContain('##');
    expect(spoken).not.toContain('**');
    expect(spoken).not.toContain('http');
    expect(spoken).not.toContain('npm');
  });

  it('queues appended sentences without cancelling the current utterance', () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );

    act(() => result.current.speak('جمله اول.', true));
    act(() => result.current.speak('جمله دوم.', true));

    expect(engine.cancel).not.toHaveBeenCalled();
    expect(engine.speak).toHaveBeenNthCalledWith(1, 'جمله اول.', 'parisa');
    expect(engine.speak).toHaveBeenNthCalledWith(2, 'جمله دوم.', 'parisa');
  });

  it('exposes deterministic call states and respects manual stop', async () => {
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine, continuous: true }),
    );

    act(() => result.current.prepareSpeech());
    expect(result.current.callState).toBe('preparing');
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.callState).toBe('listening');

    act(() => result.current.setCallState('processing'));
    expect(result.current.callState).toBe('processing');

    act(() => result.current.stop());
    expect(result.current.callState).toBe('paused');
    // Manual stop cannot be undone by an automatic resume.
    await act(async () => {
      await result.current.resume();
    });
    expect(result.current.callState).toBe('paused');
  });

  it('returns to listening after local playback and accepts another turn', async () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript,
        cilla: true,
        cillaEngine: engine,
        continuous: true,
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });

    act(() => result.current.speak('پاسخ اول'));
    await act(async () => {});
    expect(result.current.status).toBe('speaking');
    act(() => engine.end());
    await act(async () => {});
    expect(result.current.status).toBe('listening');
    expect(engine.speak).toHaveBeenCalledTimes(1);
    // Playback end replaces the recogniser that heard the assistant.
    expect(MockRecognition.instances.length).toBe(2);

    // The same live call captures the next utterance without a refresh.
    const nextRecognition = MockRecognition.instances[1];
    act(() => nextRecognition.emit('پیام دوم'));
    act(() => nextRecognition.onend?.());
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('پیام دوم');
    expect(engine.speak).toHaveBeenCalledTimes(1);
  });

  it('re-arms listening when an AI error cancels local playback', async () => {
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript: vi.fn(),
        cilla: true,
        cillaEngine: engine,
        continuous: true,
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    act(() => result.current.speak('پاسخ'));
    await act(async () => {});
    expect(result.current.status).toBe('speaking');

    act(() => result.current.cancelSpeech());
    await act(async () => {});
    expect(result.current.status).toBe('listening');
    // Cancelling playback also replaces the recogniser that heard it.
    const active = MockRecognition.instances[MockRecognition.instances.length - 1];
    expect(active.onresult).not.toBeNull();
  });

  it('reconnects local playback after a disconnect without a refresh', async () => {
    const { result } = renderHook(() =>
      useVoiceSession({
        onTranscript: vi.fn(),
        cilla: true,
        cillaEngine: engine,
        continuous: true,
      }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    act(() => result.current.stop());
    expect(result.current.callState).toBe('paused');

    act(() => result.current.beginCall());
    await act(async () => {
      await result.current.start();
    });
    expect(MockRecognition.instances).toHaveLength(2);
    expect(result.current.status).toBe('listening');
    act(() => result.current.speak('پاسخ'));
    expect(engine.speak).toHaveBeenCalledWith('پاسخ.', 'parisa');
  });

  it('disposes the engine on unmount', () => {
    const { unmount } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), cilla: true, cillaEngine: engine }),
    );
    unmount();
    expect(engine.dispose).toHaveBeenCalledTimes(1);
  });
});
