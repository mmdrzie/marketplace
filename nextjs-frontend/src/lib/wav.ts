/**
 * Browser PCM helpers for the free server-side Vosk path.
 *
 * Vosk expects 16 kHz mono PCM16 WAV. The microphone usually runs at 44.1 or
 * 48 kHz, so the captured Float32 stream is downsampled and wrapped in a small
 * WAV header before upload.
 */

export const STT_SAMPLE_RATE = 16_000;

/** Average windows into 16 kHz. Returns a copy for already-16 kHz input. */
export function downsampleTo16k(
  input: Float32Array,
  inputRate: number,
): Float32Array {
  if (!input.length) return new Float32Array(0);
  if (inputRate === STT_SAMPLE_RATE) return input.slice();
  if (!Number.isFinite(inputRate) || inputRate <= 0) return new Float32Array(0);

  const ratio = inputRate / STT_SAMPLE_RATE;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += input[j]!;
    output[i] = sum / Math.max(1, end - start);
  }
  return output;
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) {
    view.setUint8(offset + i, value.charCodeAt(i));
  }
}

/** Encode mono Float32 PCM as a 16-bit WAV Blob. */
export function encodeWavPcm16(
  samples: Float32Array,
  sampleRate = STT_SAMPLE_RATE,
): Blob {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += bytesPerSample;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/** Concatenate captured Float32 chunks without an extra copy per chunk. */
export function concatChunks(chunks: readonly Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
