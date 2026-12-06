'use client';

/**
 * Local Persian TTS adapter for the Voice Call feature.
 *
 * Runtime: the official `phonon-tts` WebAssembly package (served from the
 * site's own origin, see public/vendor/phonon-tts). The model files are the
 * Cilla Mini `phonon/` checkpoint served from /model. Those weights (~107 MB)
 * are git-ignored and fetched by `npm run model:fetch`; see
 * docs/voice-input-architecture.md. The Persian front-end
 * (normalisation, number-to-words, sentence splitting, silence trimming) is
 * the one shipped with that checkpoint in src/lib/cilla.
 *
 * This module only turns already-finalised assistant text into audio. It never
 * calls an API, sends text anywhere, or touches the conversation.
 */

import * as P from './cilla/persian';
import { getCillaTuning } from './cillaTuning';

/** Structural view of the official Phonon browser runtime (phonon-tts). */
interface CillaStream extends AsyncIterable<Float32Array> {
  cancel(): void;
  /** Timing stats from the runtime, when available. */
  readonly done?: Promise<{
    firstAudioMs?: number | null;
    totalMs?: number;
    cancelled: boolean;
  }>;
}

interface CillaModel {
  stream(
    text: string,
    options?: { voice?: string; temperature?: number; seed?: number },
  ): CillaStream;
  dispose(): void;
}

interface CillaRuntime {
  PhononTTS: {
    load(options: {
      lang: string;
      quant: string;
      device: string;
      threads: string;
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
    }): Promise<CillaModel>;
  };
}

/**
 * One preparation progress sample. `percent` is the aggregate across every
 * file the runtime has reported so far; null when no total size is known.
 */
export interface CillaLoadProgress {
  percent: number | null;
  loaded: number;
  total: number | null;
  file: string;
  cached: boolean;
}

type RuntimeLoader = () => Promise<CillaRuntime>;

const SAMPLE_RATE = 24_000;
const MODEL_BASE = '/model';
const VENDOR_BASE = '/vendor/phonon-tts';
const VOICES = ['parisa', 'voice1', 'voice2'] as const;
const DEFAULT_VOICE = 'parisa';
const MODEL_CACHE = 'phonon-tts-v1';
/** Opt-in dev trace of the exact text handed to the model. */
const TRACE_PIECES =
  process.env.NODE_ENV === 'development' &&
  process.env.NEXT_PUBLIC_CILLA_TRACE_TEXT === '1';

export type CillaStatus = 'idle' | 'loading' | 'ready' | 'speaking' | 'error';

export interface CillaTtsHandlers {
  onStatus?: (status: CillaStatus) => void;
  /** Download/preparation progress, for a first-run loading dialog. */
  onProgress?: (progress: CillaLoadProgress) => void;
  /** Fired once when playback actually starts / stops (for UI state only). */
  onSpeakingChange?: (speaking: boolean) => void;
  /** Fired once after a requested utterance has finished (or produced no audio). */
  onEnd?: () => void;
}

export interface CillaTtsEngine {
  /** Create/resume the output AudioContext synchronously inside a user gesture. */
  unlock(): void;
  /** Download/read the model from the local origin. Safe to call repeatedly. */
  load(): Promise<void>;
  ready(): boolean;
  /**
   * Queue exact text for synthesis. Consecutive texts are spoken in order.
   * The voice is captured per utterance, so changing it never alters audio
   * already generating and applies to the next utterance instead.
   */
  speak(text: string, voice?: string): void;
  /** Select the voice used by subsequent utterances. */
  setVoice(voice: string): void;
  getVoice(): string;
  /**
   * Master output node (post-gain), for audio visualisers. Null until the
   * output context has been unlocked. Connecting an AnalyserNode to this node
   * must not alter playback routing.
   */
  getOutputNode?(): AudioNode | null;
  /** Stop generation, drop queued items and silence all scheduled audio now. */
  cancel(): void;
  /**
   * Duck or restore the master playback gain. Optional so lightweight test
   * doubles and older engines keep working; real browser audio implements it.
   */
  setGain?(value: number, rampMs?: number): void;
  setHandlers(handlers: CillaTtsHandlers): void;
  /** Release the worker and audio resources. */
  dispose(): void;
}

function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Loudest 20 ms window — the silence test used by the Cilla web demo. */
function loudest(chunk: Float32Array): number {
  const windowSize = Math.floor(0.02 * SAMPLE_RATE);
  let max = 0;
  for (let i = 0; i < chunk.length; i += windowSize) {
    let sum = 0;
    const end = Math.min(i + windowSize, chunk.length);
    for (let j = i; j < end; j += 1) sum += chunk[j] * chunk[j];
    max = Math.max(max, Math.sqrt(sum / (end - i)));
  }
  return max;
}

function normalizeVoice(voice: string | undefined): string {
  return voice && (VOICES as readonly string[]).includes(voice) ? voice : DEFAULT_VOICE;
}

export function isCillaModelCached(modelBaseUrl = MODEL_BASE): Promise<boolean> {
  if (typeof caches === 'undefined') return Promise.resolve(false);
  try {
    return caches
      .match(`${modelBaseUrl}/model.safetensors`, { cacheName: MODEL_CACHE })
      .then((response) => Boolean(response))
      .catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

class CillaBrowserEngine implements CillaTtsEngine {
  private model: CillaModel | null = null;
  private tokenCounter: ((text: string) => number) | null = null;
  private loadPromise: Promise<void> | null = null;
  private audioContext: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private sources = new Set<AudioBufferSourceNode>();
  private activeStream: CillaStream | null = null;
  private nextPlayTime = 0;
  private generation = 0;
  private queue: { text: string; voice: string }[] = [];
  private running = false;
  private speaking = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private handlers: CillaTtsHandlers = {};
  private status: CillaStatus = 'idle';
  private voice: string;
  private readonly runtimeLoader: RuntimeLoader | undefined;
  /** Log the first audio timing once per newly queued assistant turn. */
  private traceFirstAudio = false;

  constructor(voice: string = DEFAULT_VOICE, runtimeLoader?: RuntimeLoader) {
    this.voice = normalizeVoice(voice);
    this.runtimeLoader = runtimeLoader;
  }

  setHandlers(handlers: CillaTtsHandlers): void {
    this.handlers = handlers;
  }

  private setStatus(next: CillaStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.handlers.onStatus?.(next);
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    if (next) this.setStatus('speaking');
    this.handlers.onSpeakingChange?.(next);
  }

  ready(): boolean {
    return this.model !== null;
  }

  setVoice(voice: string): void {
    this.voice = normalizeVoice(voice);
  }

  getVoice(): string {
    return this.voice;
  }

  getOutputNode(): AudioNode | null {
    return this.gainNode;
  }

  /** Must be called from a click/tap handler: Web Audio autoplay policy. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.audioContext || this.audioContext.state === 'closed') {
      const Ctor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.audioContext = new Ctor();
      this.nextPlayTime = this.audioContext.currentTime + 0.04;
    }
    if (!this.gainNode && typeof this.audioContext.createGain === 'function') {
      this.gainNode = this.audioContext.createGain();
      this.gainNode.gain.value = 1;
      this.gainNode.connect(this.audioContext.destination);
    }
    if (this.audioContext.state === 'suspended') {
      void this.audioContext.resume().catch(() => {});
    }
  }

  /** Duck during an unconfirmed barge-in candidate; restore when it fails. */
  setGain(value: number, rampMs = 80): void {
    const gain = this.gainNode;
    const context = this.audioContext;
    if (!gain || !context) return;
    const clamped = Math.max(0, Math.min(1, value));
    const now = context.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(clamped, now + Math.max(0, rampMs) / 1000);
    } catch {
      gain.gain.value = clamped;
    }
  }

  async load(): Promise<void> {
    if (this.model) return;
    if (this.loadPromise) return this.loadPromise;
    this.setStatus('loading');

    this.loadPromise = (async () => {
      // Plain ES module from our own origin: avoids bundler/worker URL rewriting.
      const runtime = this.runtimeLoader
        ? await this.runtimeLoader()
        : ((await import(
            /* webpackIgnore: true */ `${VENDOR_BASE}/index.js`
          )) as CillaRuntime);

      // The runtime reports per-file progress. The weights file is the only
      // large one, so ask the server for its exact size first; otherwise a
      // small file finishing first could make the bar jump to 100% and then
      // fall back when the weights start.
      let expectedBytes: number | null = null;
      try {
        const head = await fetch(`${MODEL_BASE}/model.safetensors`, {
          method: 'HEAD',
        });
        if (head.ok) {
          const length = Number(head.headers.get('content-length'));
          if (Number.isFinite(length) && length > 0) expectedBytes = length;
        }
      } catch {
        // A server without HEAD support still gets aggregate progress below.
      }

      const fileTotals = new Map<string, number>();
      const fileLoaded = new Map<string, number>();
      let lastLoaded = 0;
      let lastTotal = 0;
      const reportProgress = (update: {
        file: string;
        loaded: number;
        total: number | null;
        cached: boolean;
      }): void => {
        const total = Math.max(update.total ?? update.loaded, update.loaded);
        fileTotals.set(update.file, total);
        fileLoaded.set(update.file, update.loaded);
        let aggregateLoaded = 0;
        let aggregateTotal = 0;
        for (const [file, size] of fileTotals) {
          aggregateTotal += size;
          aggregateLoaded += Math.min(fileLoaded.get(file) ?? 0, size);
        }
        const denominator = expectedBytes ?? aggregateTotal;
        const loaded = expectedBytes
          ? Math.min(aggregateLoaded, expectedBytes)
          : aggregateLoaded;
        lastLoaded = loaded;
        lastTotal = denominator;
        const percent =
          denominator > 0
            ? Math.min(99, Math.round((loaded / denominator) * 100))
            : null;
        this.handlers.onProgress?.({
          ...update,
          loaded,
          total: denominator > 0 ? denominator : null,
          percent,
        });
      };

      const tokenizerResponse = await fetch(`${MODEL_BASE}/tokenizer.json`);
      if (!tokenizerResponse.ok) {
        throw new Error(`tokenizer.json: ${tokenizerResponse.status}`);
      }
      this.tokenCounter = P.makeTokenCounter(await tokenizerResponse.json());

      const voices: Record<string, string> = {};
      for (const voice of VOICES) {
        voices[voice] = `${MODEL_BASE}/voices/${voice}.safetensors`;
      }

      this.model = await runtime.PhononTTS.load({
        lang: 'none',
        quant: 'f32',
        device: 'cpu',
        threads: 'auto',
        model: {
          weights: { f32: `${MODEL_BASE}/model.safetensors` },
          tokenizer: `${MODEL_BASE}/tokenizer.json`,
          config: `${MODEL_BASE}/config.json`,
          voices,
          defaultVoice: this.voice,
        },
        onProgress: reportProgress,
      });
      // Keep 99% until the worker is actually ready, then close the dialog.
      this.handlers.onProgress?.({
        file: 'ready',
        loaded: lastLoaded || 1,
        total: lastTotal || 1,
        percent: 100,
        cached: false,
      });
      this.setStatus('ready');
    })();

    try {
      return await this.loadPromise;
    } catch (error) {
      this.loadPromise = null;
      this.setStatus('error');
      throw error;
    }
  }

  speak(text: string, voice?: string): void {
    if (!text.trim()) return;
    // New text arriving during the post-playback idle window belongs to the
    // same spoken turn. Drop the pending "turn finished" timer; the drain that
    // starts below will arm a new one after the new audio is scheduled.
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (!this.running && this.queue.length === 0) this.traceFirstAudio = true;
    this.queue.push({ text, voice: normalizeVoice(voice ?? this.voice) });
    if (!this.running) void this.drain();
  }

  private async drain(): Promise<void> {
    this.running = true;
    const generation = this.generation;
    try {
      while (this.queue.length > 0 && generation === this.generation) {
        const item = this.queue.shift() as { text: string; voice: string };
        await this.speakOne(item.text, item.voice, generation);
      }
    } catch {
      // `load()` already reported the failure through onStatus; silence is
      // preferable to an unhandled rejection in a background voice turn.
    } finally {
      this.running = false;
      if (generation !== this.generation) return;
      if (this.queue.length > 0) {
        void this.drain();
        return;
      }
      // Let already-scheduled PCM finish before announcing the end of the turn.
      const remainingMs = this.audioContext
        ? Math.max(0, (this.nextPlayTime - this.audioContext.currentTime) * 1000) + 120
        : 0;
      if (this.idleTimer !== null) clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        this.idleTimer = null;
        if (generation !== this.generation) return;
        // A new utterance may have been queued after this timer was armed.
        // Never report the turn as finished while work is still in flight.
        if (this.running || this.queue.length > 0) return;
        this.setSpeaking(false);
        this.setStatus('ready');
        this.handlers.onEnd?.();
      }, remainingMs);
    }
  }

  private async speakOne(text: string, voice: string, generation: number): Promise<void> {
    if (!this.model) await this.load();
    if (generation !== this.generation || !this.model) return;

    const pieces = P.textToPieces(text, this.tokenCounter);
    if (!pieces.length) return;
    if (TRACE_PIECES) {
      console.debug('[cilla-tts] text', {
        count: pieces.length,
        text,
      });
    }

    for (let i = 0; i < pieces.length; i += 1) {
      if (generation !== this.generation) return;
      if (TRACE_PIECES) {
        console.debug('[cilla-tts] piece', {
          index: i,
          text: pieces[i],
        });
      }
      await this.streamPiece(pieces[i], voice, generation);
    }
  }

  private schedule(pcm: Float32Array, generation: number): void {
    const context = this.audioContext;
    if (!context || !pcm.length || generation !== this.generation) return;

    const tuning = getCillaTuning();
    const rate = tuning.rate;
    const buffer = context.createBuffer(1, pcm.length, SAMPLE_RATE);
    buffer.getChannelData(0).set(pcm);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(this.gainNode ?? context.destination);
    source.onended = () => this.sources.delete(source);
    this.sources.add(source);

    const now = context.currentTime;
    if (this.nextPlayTime < now + 0.02) this.nextPlayTime = now + 0.04;
    const startAt = this.nextPlayTime;
    source.start(startAt);
    this.nextPlayTime += buffer.duration / rate;
    this.setSpeaking(true);
  }

  private async streamPiece(
    piece: string,
    voice: string,
    generation: number,
  ): Promise<void> {
    const model = this.model;
    if (!model) return;

    const keep = Math.floor(0.12 * SAMPLE_RATE);
    let started = false;
    let lead: Float32Array = new Float32Array(0);
    let held: Float32Array[] = [];
    let sumSquares = 0;
    let count = 0;

    const tuning = getCillaTuning();
    const stream = model.stream(piece, {
      voice,
      temperature: tuning.temperature,
      ...(tuning.seed !== null ? { seed: tuning.seed } : {}),
    });
    this.activeStream = stream;
    if (this.traceFirstAudio) {
      this.traceFirstAudio = false;
      if (process.env.NODE_ENV === 'development') {
        void stream.done
          ?.then((stats) => {
            if (stats.firstAudioMs == null) return;
            console.debug('[cilla-tts] first-audio', {
              ms: Math.round(stats.firstAudioMs),
              totalMs: stats.totalMs ? Math.round(stats.totalMs) : undefined,
              cancelled: stats.cancelled,
            });
          })
          .catch(() => {
            // stats are diagnostic only
          });
      }
    }

    try {
      for await (const chunk of stream) {
        if (generation !== this.generation) {
          stream.cancel();
          return;
        }
        for (let j = 0; j < chunk.length; j += 1) sumSquares += chunk[j] * chunk[j];
        count += chunk.length;
        const isSpeech =
          loudest(chunk) > Math.max(0.001, 0.04 * Math.sqrt(sumSquares / Math.max(count, 1)));

        if (!started) {
          if (!isSpeech) {
            lead = concat(lead, chunk);
            if (lead.length > keep) lead = lead.slice(lead.length - keep);
            continue;
          }
          started = true;
          this.schedule(
            P.cleanStart(
              concat(lead, chunk),
              SAMPLE_RATE,
              tuning.startMuteMs,
              tuning.startFadeMs,
            ),
            generation,
          );
        } else if (isSpeech) {
          for (const pending of held) this.schedule(pending, generation);
          held = [];
          this.schedule(chunk, generation);
        } else {
          held.push(chunk);
        }
      }
      if (started && held.length > 0 && generation === this.generation) {
        this.schedule(concat(...held).slice(0, keep), generation);
      }
    } finally {
      if (this.activeStream === stream) this.activeStream = null;
    }
    // A clause continues the same sentence; a full sentence gets a natural
    // pause. The tuning defaults favour a calm pace over a rushed delivery.
    const clauseEnd = /[،؛:]\s*\.?$/u.test(piece.trim());
    this.nextPlayTime +=
      (clauseEnd ? tuning.clausePauseMs : tuning.sentencePauseMs) / 1000;
  }

  cancel(): void {
    this.generation += 1;
    this.queue = [];
    this.traceFirstAudio = false;
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.activeStream) {
      try {
        this.activeStream.cancel();
      } catch {
        // stream may already be finished
      }
      this.activeStream = null;
    }
    for (const source of this.sources) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // source may already have ended
      }
      source.disconnect();
    }
    this.sources.clear();
    this.nextPlayTime = 0;
    this.setGain(1, 0);
    this.setSpeaking(false);
    if (this.status === 'speaking') this.setStatus('ready');
  }

  dispose(): void {
    this.cancel();
    this.model?.dispose();
    this.model = null;
    this.tokenCounter = null;
    this.loadPromise = null;
    this.gainNode?.disconnect();
    this.gainNode = null;
    if (this.audioContext && this.audioContext.state !== 'closed') {
      void this.audioContext.close().catch(() => {});
    }
    this.audioContext = null;
    this.setStatus('idle');
  }
}

/** Isolated engine for tests (no singleton, injectable runtime). */
export function createCillaEngine(voice?: string, runtimeLoader?: RuntimeLoader): CillaTtsEngine {
  return new CillaBrowserEngine(voice, runtimeLoader);
}

let singleton: CillaBrowserEngine | null = null;

declare global {
  interface Window {
    /** Dev-only audio audition handle; never set in production. */
    __cillaEngine?: CillaTtsEngine;
  }
}

/** Shared engine: the model is downloaded and cached only once per page. */
export function getCillaEngine(): CillaTtsEngine {
  if (!singleton) singleton = new CillaBrowserEngine();
  if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
    window.__cillaEngine = singleton;
  }
  return singleton;
}

/** Test helper — replaces the shared instance with a fresh one. */
export function resetCillaEngine(): void {
  singleton?.dispose();
  singleton = null;
}
