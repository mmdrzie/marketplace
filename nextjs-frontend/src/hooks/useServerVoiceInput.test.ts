import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const { transcribeVoice } = vi.hoisted(() => ({
  transcribeVoice: vi.fn(
    async (_blob: Blob, _signal?: AbortSignal) => {
      void _blob;
      void _signal;
      return 'سلام، یه ماشین می‌خوام';
    },
  ),
}));

vi.mock('@/lib/voiceApi', () => ({
  transcribeVoice,
}));

import { useServerVoiceInput } from './useServerVoiceInput';

class FakeProcessor {
  onaudioprocess: ((event: unknown) => void) | null = null;
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeGain {
  gain = { value: 1 };
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeSource {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeAudioContext {
  state = 'running';
  sampleRate = 48_000;
  destination = {};
  processor = new FakeProcessor();
  gain = new FakeGain();
  source = new FakeSource();
  createMediaStreamSource = vi.fn(() => this.source);
  createScriptProcessor = vi.fn(() => this.processor);
  createGain = vi.fn(() => this.gain);
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {
    this.state = 'closed';
  });
}

const track = { stop: vi.fn() };
const getUserMedia = vi.fn(async (constraints?: MediaStreamConstraints) => {
  void constraints;
  return { getTracks: () => [track] };
});

let clock = 0;

function emit(
  context: FakeAudioContext,
  amplitude: number,
  stepMs = 90,
): void {
  clock += stepMs;
  act(() => {
    context.processor.onaudioprocess?.({
      inputBuffer: {
        getChannelData: () => new Float32Array(4096).fill(amplitude),
      },
    });
  });
}

/** Four ~90 ms speech chunks followed by enough silence to close a turn. */
function speakUtterance(context: FakeAudioContext): void {
  for (let i = 0; i < 5; i += 1) emit(context, 0.1);
  for (let i = 0; i < 10; i += 1) emit(context, 0);
}

function setWindowProp(name: string, value: unknown) {
  Object.defineProperty(window, name, {
    value,
    configurable: true,
    writable: true,
  });
}

async function startHook() {
  const onTranscript = vi.fn();
  const { result } = renderHook(() =>
    useServerVoiceInput({ onTranscript }),
  );
  await act(async () => {});
  expect(result.current.supported).toBe(true);
  await act(async () => {
    await result.current.start();
  });
  const context = (window.AudioContext as unknown as ReturnType<typeof vi.fn>)
    .mock.results[0]?.value as FakeAudioContext;
  return { result, onTranscript, context };
}

beforeEach(() => {
  clock = 0;
  vi.clearAllMocks();
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  setWindowProp(
    'AudioContext',
    vi.fn(function AudioContextMock() {
      return new FakeAudioContext();
    }),
  );
  Object.defineProperty(window, 'isSecureContext', {
    value: true,
    configurable: true,
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'AudioContext');
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('useServerVoiceInput', () => {
  it('listens continuously and transcribes as soon as the user stops speaking', async () => {
    const { result, onTranscript, context } = await startHook();
    expect(result.current.status).toBe('listening');
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: expect.objectContaining({
        channelCount: 1,
        echoCancellation: true,
      }),
    });

    speakUtterance(context);
    await act(async () => {});

    expect(transcribeVoice).toHaveBeenCalledTimes(1);
    expect(transcribeVoice.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(onTranscript).toHaveBeenCalledWith('سلام، یه ماشین می‌خوام');
    // The loop parks until the assistant answer is delivered.
    expect(result.current.status).toBe('waiting');

    act(() => result.current.resume());
    expect(result.current.status).toBe('listening');
  });

  it('ignores coughs and clicks without uploading audio', async () => {
    const { result, context } = await startHook();

    emit(context, 0.1);
    emit(context, 0.1);
    for (let i = 0; i < 10; i += 1) emit(context, 0);
    await act(async () => {});

    expect(transcribeVoice).not.toHaveBeenCalled();
    expect(result.current.status).toBe('listening');
    expect(result.current.hint).toContain('کوتاه');
  });

  it('does not capture audio while the assistant is answering', async () => {
    const { result, onTranscript, context } = await startHook();

    speakUtterance(context);
    await act(async () => {});
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('waiting');

    // Still paused: another utterance must be ignored.
    speakUtterance(context);
    await act(async () => {});
    expect(transcribeVoice).toHaveBeenCalledTimes(1);

    act(() => result.current.resume());
    speakUtterance(context);
    await act(async () => {});
    expect(transcribeVoice).toHaveBeenCalledTimes(2);
  });

  it('keeps the conversation alive after a transcription failure', async () => {
    transcribeVoice.mockRejectedValueOnce(
      Object.assign(new Error('down'), { code: 'STT_UNAVAILABLE' }),
    );
    const { result, context } = await startHook();

    speakUtterance(context);
    await act(async () => {});

    expect(result.current.status).toBe('listening');
    expect(result.current.error?.code).toBe('stt-unavailable');

    speakUtterance(context);
    await act(async () => {});
    expect(result.current.error).toBeNull();
    expect(result.current.status).toBe('waiting');
  });

  it('explains a too-large clip instead of blaming the service', async () => {
    transcribeVoice.mockRejectedValueOnce(
      Object.assign(new Error('too large'), {
        code: 'VALIDATION_ERROR',
        status: 413,
      }),
    );
    const { result, context } = await startHook();

    speakUtterance(context);
    await act(async () => {});

    expect(result.current.status).toBe('listening');
    expect(result.current.error?.code).toBe('stt-too-long');
  });

  it('retries with plain audio constraints when the browser rejects advanced ones', async () => {
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('constraints'), { name: 'OverconstrainedError' }),
    );
    const { result } = await startHook();

    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia.mock.calls[1]?.[0]).toEqual({ audio: true });
    expect(result.current.status).toBe('listening');

    await act(async () => {
      await result.current.stop();
    });
  });

  it('maps a denied microphone to a clear error', async () => {
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
    );
    const { result } = renderHook(() =>
      useServerVoiceInput({ onTranscript: vi.fn() }),
    );
    await act(async () => {});

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe('error');
    expect(result.current.error?.code).toBe('permission-denied');
  });

  it('stops the microphone and returns to idle', async () => {
    const { result, context } = await startHook();
    await act(async () => {
      await result.current.stop();
    });

    expect(result.current.status).toBe('idle');
    expect(track.stop).toHaveBeenCalled();
    expect(context.close).toHaveBeenCalled();
  });

  it('does not expose the fallback on an insecure page', async () => {
    Object.defineProperty(window, 'isSecureContext', {
      value: false,
      configurable: true,
    });
    const { result } = renderHook(() =>
      useServerVoiceInput({ onTranscript: vi.fn() }),
    );
    await act(async () => {});

    expect(result.current.supported).toBe(false);
  });
});
