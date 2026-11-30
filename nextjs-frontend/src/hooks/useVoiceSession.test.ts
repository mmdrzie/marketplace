import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useVoiceSession } from './useVoiceSession';

class MockRecognition {
  static instances: MockRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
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

  emit(text: string, isFinal: boolean) {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal, 0: { transcript: text } }],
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
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'SpeechRecognition');
    Reflect.deleteProperty(window, 'webkitSpeechRecognition');
    Reflect.deleteProperty(window, 'AudioContext');
    Reflect.deleteProperty(window, 'webkitAudioContext');
    Reflect.deleteProperty(window, 'SpeechSynthesisUtterance');
    Reflect.deleteProperty(window, 'speechSynthesis');
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('is unsupported and all actions are no-ops without Web Speech', async () => {
    Reflect.deleteProperty(window, 'SpeechRecognition');
    const onTranscript = vi.fn();
    const { result } = renderHook(() => useVoiceSession({ onTranscript }));
    await act(async () => {});

    expect(result.current.supported).toBe(false);
    expect(result.current.status).toBe('unsupported');
    await act(async () => {
      await result.current.start();
    });
    act(() => {
      result.current.speak('سلام');
      result.current.cancelSpeech();
      result.current.toggle();
      result.current.stop();
    });
    expect(MockRecognition.instances).toHaveLength(0);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(synthesis.speak).not.toHaveBeenCalled();
    expect(result.current.status).toBe('unsupported');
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
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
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
    const { result } = renderHook(() => useVoiceSession({ onTranscript }));
    await act(async () => {});
    await act(async () => {
      await result.current.start();
    });
    const recognition = MockRecognition.instances[0];

    act(() => recognition.emit('در حال', false));
    expect(result.current.status).toBe('transcribing');
    expect(onTranscript).not.toHaveBeenCalled();

    act(() => recognition.emit('سلام دنیا', true));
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

  it('barges in when the user speaks over synthesis', async () => {
    const onUserSpeech = vi.fn();
    const { result } = renderHook(() =>
      useVoiceSession({ onTranscript: vi.fn(), onUserSpeech }),
    );
    await act(async () => {});
    act(() => result.current.speak('پاسخ طولانی'));
    await act(async () => {});

    sampleValue = 255;
    act(() => tick());

    expect(onUserSpeech).toHaveBeenCalledTimes(1);
    expect(synthesis.cancel).toHaveBeenCalled();
    expect(result.current.status).toBe('interrupted');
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
});
