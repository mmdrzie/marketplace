import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./cilla/persian', () => ({
  makeTokenCounter: vi.fn(() => () => 4),
  // One "sentence" per request keeps the assertions focused on the engine.
  textToPieces: vi.fn((text: string) => [text]),
  cleanStart: vi.fn((pcm: Float32Array) => pcm),
}));

import { createCillaEngine, type CillaLoadProgress } from './cillaTts';

interface LoadOptions {
  lang: string;
  quant: string;
  device: string;
  model: {
    weights: { f32: string };
    tokenizer: string;
    config: string;
    voices: Record<string, string>;
    defaultVoice: string;
  };
  onProgress?: (progress: {
    file: string;
    loaded: number;
    total: number | null;
    cached: boolean;
  }) => void;
}

class FakeStream {
  cancelled = false;
  readonly sampleRate = 24000;
  readonly done = Promise.resolve({ cancelled: false });

  constructor(readonly chunks: Float32Array[]) {}

  cancel(): void {
    this.cancelled = true;
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<Float32Array> {
    for (const chunk of this.chunks) {
      await Promise.resolve();
      yield chunk;
    }
  }
}

class FakePhononTTS {
  static instances: FakePhononTTS[] = [];
  static streamFactory: ((text: string) => FakeStream) | null = null;
  readonly streams: FakeStream[] = [];
  readonly spoken: {
    text: string;
    voice?: string;
    temperature?: number;
    seed?: number | bigint;
  }[] = [];
  disposed = false;

  static load = vi.fn(async (options: LoadOptions) => {
    void options;
    const model = new FakePhononTTS();
    FakePhononTTS.instances.push(model);
    return model;
  });

  stream(
    text: string,
    options?: { voice?: string; temperature?: number; seed?: number | bigint },
  ): FakeStream {
    this.spoken.push({
      text,
      voice: options?.voice,
      temperature: options?.temperature,
      seed: options?.seed,
    });
    const stream =
      FakePhononTTS.streamFactory?.(text) ??
      new FakeStream([
        new Float32Array(2400).fill(0.5), // 100 ms of clearly audible PCM
        new Float32Array(2400).fill(0.5),
      ]);
    this.streams.push(stream);
    void text;
    return stream;
  }

  dispose(): void {
    this.disposed = true;
  }
}

/** A stream whose first chunk waits until the test releases it. */
class GatedStream extends FakeStream {
  private releaseGate!: () => void;
  private markStarted!: () => void;
  readonly started: Promise<void>;
  private readonly gate: Promise<void>;

  constructor() {
    super([
      new Float32Array(2400).fill(0.5),
      new Float32Array(2400).fill(0.5),
    ]);
    this.started = new Promise((resolve) => {
      this.markStarted = resolve;
    });
    this.gate = new Promise((resolve) => {
      this.releaseGate = resolve;
    });
  }

  release(): void {
    this.releaseGate();
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<Float32Array> {
    this.markStarted();
    await this.gate;
    yield* super[Symbol.asyncIterator]();
  }
}

class FakeSource {
  buffer: { duration: number } | null = null;
  onended: (() => void) | null = null;
  playbackRate = { value: 1 };
  start = vi.fn();
  stop = vi.fn();
  disconnect = vi.fn();
  connect = vi.fn();
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state = 'running';
  currentTime = 0;
  destination = {};
  readonly sources: FakeSource[] = [];

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createBuffer(_channels: number, length: number, sampleRate: number) {
    return {
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    };
  }

  createBufferSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }

  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);
}

function setWindowProp(name: string, value: unknown): void {
  Object.defineProperty(window, name, { value, configurable: true, writable: true });
}

describe('cillaTts engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    FakePhononTTS.instances.length = 0;
    FakePhononTTS.streamFactory = null;
    FakeAudioContext.instances.length = 0;
    setWindowProp('AudioContext', FakeAudioContext);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ model: { vocab: {}, merges: [] } }) }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'AudioContext');
  });

  it('loads the local checkpoint through the official runtime and reports ready', async () => {
    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    const statuses: string[] = [];
    engine.setHandlers({ onStatus: (s) => statuses.push(s) });

    await engine.load();

    expect(engine.ready()).toBe(true);
    expect(FakePhononTTS.load).toHaveBeenCalledTimes(1);
    const options = vi.mocked(FakePhononTTS.load).mock.calls[0][0];
    expect(options.lang).toBe('none');
    expect(options.quant).toBe('f32');
    expect(options.device).toBe('cpu');
    expect(options.model.weights.f32).toBe('/model/model.safetensors');
    expect(options.model.config).toBe('/model/config.json');
    expect(options.model.voices).toEqual({
      parisa: '/model/voices/parisa.safetensors',
      voice1: '/model/voices/voice1.safetensors',
      voice2: '/model/voices/voice2.safetensors',
    });
    expect(options.model.defaultVoice).toBe('parisa');
    expect(statuses).toEqual(['loading', 'ready']);
    expect(vi.mocked(fetch)).toHaveBeenCalledWith('/model/tokenizer.json');
  });

  it('reports preparation progress and finishes at 100%', async () => {
    vi.mocked(fetch).mockImplementation(async (_input, init) => {
      if (init?.method === 'HEAD') {
        return {
          ok: true,
          headers: { get: () => '100' },
        } as unknown as Response;
      }
      return {
        ok: true,
        json: async () => ({ model: { vocab: {}, merges: [] } }),
      } as Response;
    });
    const progress: CillaLoadProgress[] = [];
    const runtime = {
      PhononTTS: {
        load: vi.fn(async (options: LoadOptions) => {
          options.onProgress?.({
            file: 'tokenizer',
            loaded: 10,
            total: 10,
            cached: true,
          });
          options.onProgress?.({
            file: 'weights',
            loaded: 25,
            total: 100,
            cached: false,
          });
          options.onProgress?.({
            file: 'weights',
            loaded: 100,
            total: 100,
            cached: false,
          });
          return new FakePhononTTS();
        }),
      },
    };
    const engine = createCillaEngine(undefined, async () => runtime);
    engine.setHandlers({ onProgress: (sample) => progress.push(sample) });

    await engine.load();

    // The preflight size keeps the small tokenizer from claiming 100%.
    expect(progress[0]?.percent).toBe(10);
    expect(progress.some((sample) => sample.percent === 35)).toBe(true);
    expect(progress.some((sample) => sample.percent === 99)).toBe(true);
    expect(progress.at(-1)).toMatchObject({ percent: 100, total: 100 });
    expect(engine.ready()).toBe(true);
  });

  it('unlocks Web Audio synchronously and resumes a suspended context', async () => {
    const suspended = new FakeAudioContext();
    suspended.state = 'suspended';
    setWindowProp(
      'AudioContext',
      vi.fn(function AudioContextMock() {
        return suspended;
      }),
    );

    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    engine.unlock();

    expect(FakeAudioContext.instances).toContain(suspended);
    expect(suspended.resume).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });

  it('defaults to parisa and passes each selected voice to the inference engine', async () => {
    const engine = createCillaEngine(undefined, async () => ({ PhononTTS: FakePhononTTS }));
    expect(engine.getVoice()).toBe('parisa');
    engine.unlock();
    await engine.load();

    engine.speak('پاسخ اول');
    await vi.runAllTimersAsync();
    engine.setVoice('voice1');
    engine.speak('پاسخ دوم');
    await vi.runAllTimersAsync();
    engine.setVoice('voice2');
    engine.speak('پاسخ سوم');
    await vi.runAllTimersAsync();

    const model = FakePhononTTS.instances[0];
    expect(model.spoken.map((s) => s.voice)).toEqual(['parisa', 'voice1', 'voice2']);
    expect(model.spoken.map((s) => s.text)).toEqual(['پاسخ اول', 'پاسخ دوم', 'پاسخ سوم']);
  });

  it('uses the natural default sampling without an arbitrary seed', async () => {
    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    engine.unlock();
    await engine.load();

    engine.speak('پاسخ');
    await vi.runAllTimersAsync();

    const model = FakePhononTTS.instances[0];
    expect(model.spoken[0]?.temperature).toBe(0.3);
    expect(model.spoken[0]?.seed).toBeUndefined();
    expect(FakeAudioContext.instances[0].sources[0]?.playbackRate.value).toBe(1);
  });

  it('applies an explicit per-utterance voice without changing the persistent default', async () => {
    const engine = createCillaEngine(undefined, async () => ({ PhononTTS: FakePhononTTS }));
    engine.unlock();
    await engine.load();

    engine.speak('پاسخ', 'voice2');
    await vi.runAllTimersAsync();

    expect(FakePhononTTS.instances[0].spoken[0].voice).toBe('voice2');
    expect(engine.getVoice()).toBe('parisa');
  });

  it('speaks only finalized text, in order, without overlapping audio', async () => {
    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    const spoken: boolean[] = [];
    const ended = vi.fn();
    engine.setHandlers({ onSpeakingChange: (s) => spoken.push(s), onEnd: ended });
    engine.unlock();
    await engine.load();

    engine.speak('پاسخ اول');
    await vi.runAllTimersAsync();
    engine.speak('پاسخ دوم');
    await vi.runAllTimersAsync();

    const model = FakePhononTTS.instances[0];
    expect(model.streams).toHaveLength(2);
    expect(spoken[0]).toBe(true);
    expect(spoken).toContain(false);
    expect(ended).toHaveBeenCalledTimes(2);
    const context = FakeAudioContext.instances[0];
    expect(context.sources.length).toBeGreaterThan(0);
    for (const source of context.sources) expect(source.start).toHaveBeenCalled();
  });

  it('does not finish the turn while newly queued text is still generating', async () => {
    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    const ended = vi.fn();
    engine.setHandlers({ onEnd: ended });
    engine.unlock();
    await engine.load();

    engine.speak('پاسخ اول');
    // Let the first utterance schedule its audio and arm the idle timer.
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    expect(ended).not.toHaveBeenCalled();

    // The next sentence arrives during the idle window, but its synthesis is
    // slow. The old timer must not report the turn as finished while the new
    // utterance is still generating.
    const gated = new GatedStream();
    FakePhononTTS.streamFactory = () => gated;
    engine.speak('پاسخ دوم');
    await gated.started;
    await vi.advanceTimersByTimeAsync(400);
    expect(ended).not.toHaveBeenCalled();

    gated.release();
    await vi.runAllTimersAsync();
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('cancels generation, queued text and scheduled audio immediately', async () => {
    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    engine.unlock();
    await engine.load();

    engine.speak('پاسخ اول');
    engine.speak('پاسخ دوم'); // queued while the first turn is generating
    // Let the first chunk reach WebAudio, then interrupt mid-utterance.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    engine.cancel();
    await vi.runAllTimersAsync();

    const model = FakePhononTTS.instances[0];
    expect(model.streams).toHaveLength(1);
    expect(model.streams[0].cancelled).toBe(true);
    const context = FakeAudioContext.instances[0];
    expect(context.sources.length).toBeGreaterThan(0);
    for (const source of context.sources) expect(source.stop).toHaveBeenCalled();
  });

  it('does not let stale async work restart playback after cancel', async () => {
    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    const ended = vi.fn();
    engine.setHandlers({ onEnd: ended });
    engine.unlock();

    // Start loading, cancel before it resolves, then speak again only after a
    // fresh activation. The cancelled generation must never schedule audio.
    engine.speak('پاسخ منسوخ');
    engine.cancel();
    await engine.load();

    const context = FakeAudioContext.instances[0];
    expect(context.sources).toHaveLength(0);
    expect(ended).not.toHaveBeenCalled();
  });

  it('disposes the worker and audio context on unmount', async () => {
    const engine = createCillaEngine('parisa', async () => ({ PhononTTS: FakePhononTTS }));
    engine.unlock();
    await engine.load();

    engine.dispose();

    expect(FakePhononTTS.instances[0].disposed).toBe(true);
    expect(FakeAudioContext.instances[0].close).toHaveBeenCalledTimes(1);
    expect(engine.ready()).toBe(false);
  });
});
