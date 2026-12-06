import { describe, expect, it } from 'vitest';
import {
  concatChunks,
  downsampleTo16k,
  encodeWavPcm16,
} from './wav';

function ascii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(view.getUint8(offset + i));
  return out;
}

describe('downsampleTo16k', () => {
  it('averages 48 kHz input into 16 kHz', () => {
    const input = new Float32Array(48_000).fill(0.5);
    const output = downsampleTo16k(input, 48_000);
    expect(output.length).toBe(16_000);
    expect(output[0]).toBeCloseTo(0.5);
    expect(output[15_999]).toBeCloseTo(0.5);
  });

  it('returns a copy for already-16 kHz input', () => {
    const input = new Float32Array([0.1, 0.2]);
    const output = downsampleTo16k(input, 16_000);
    expect(output).toEqual(input);
    expect(output).not.toBe(input);
  });

  it('handles empty or invalid input', () => {
    expect(downsampleTo16k(new Float32Array(0), 48_000).length).toBe(0);
    expect(downsampleTo16k(new Float32Array([0.1]), 0).length).toBe(0);
  });
});

describe('encodeWavPcm16', () => {
  it('writes a mono 16 kHz PCM16 WAV header', async () => {
    const blob = encodeWavPcm16(new Float32Array([0, 0.5, -0.5]), 16_000);
    const view = new DataView(await blob.arrayBuffer());

    expect(ascii(view, 0, 4)).toBe('RIFF');
    expect(ascii(view, 8, 4)).toBe('WAVE');
    expect(ascii(view, 12, 4)).toBe('fmt ');
    expect(ascii(view, 36, 4)).toBe('data');
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(6);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBeGreaterThan(0);
    expect(view.getInt16(48, true)).toBeLessThan(0);
  });
});

describe('concatChunks', () => {
  it('joins captured chunks in order', () => {
    expect(Array.from(concatChunks([
      new Float32Array([1, 2]),
      new Float32Array([3]),
    ]))).toEqual([1, 2, 3]);
    expect(concatChunks([]).length).toBe(0);
  });
});
