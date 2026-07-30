import { describe, it, expect } from 'vitest';
import { makeBuffer } from './setup-audio-mocks';
import {
  spliceReactionsIntoBuffer,
  concatenateBuffers,
  audioBufferToWavBlob,
} from '../audio-utils';

const SR = 44100;

describe('spliceReactionsIntoBuffer', () => {
  it('splices a mono reaction into a stereo segment (up-mix to 2ch)', () => {
    // 1 second stereo segment: L=0.5, R=-0.5
    const seg = makeBuffer(2, SR, SR, [0.5, -0.5]);
    // 0.5 second mono reaction filled with 0.25
    const reaction = makeBuffer(1, SR / 2, SR, [0.25]);

    const out = spliceReactionsIntoBuffer(seg, [{ positionSec: 0.5, buffer: reaction }]);

    expect(out.numberOfChannels).toBe(2);
    expect(out.length).toBe(SR + SR / 2);

    const cut = Math.floor(0.5 * SR);
    for (let ch = 0; ch < 2; ch++) {
      const data = out.getChannelData(ch);
      const segVal = ch === 0 ? 0.5 : -0.5;
      // Before cut: original segment
      expect(data[0]).toBeCloseTo(segVal);
      expect(data[cut - 1]).toBeCloseTo(segVal);
      // Reaction region: mono value duplicated to both channels
      expect(data[cut]).toBeCloseTo(0.25);
      expect(data[cut + SR / 2 - 1]).toBeCloseTo(0.25);
      // After reaction: rest of original segment
      expect(data[cut + SR / 2]).toBeCloseTo(segVal);
      expect(data[out.length - 1]).toBeCloseTo(segVal);
    }
  });

  it('splices a stereo reaction into a mono segment (down-mix to 1ch)', () => {
    const seg = makeBuffer(1, SR, SR, [0.5]);
    // Stereo reaction: L=0.1, R=0.9 — down-mix keeps channel 0
    const reaction = makeBuffer(2, SR / 4, SR, [0.1, 0.9]);

    const out = spliceReactionsIntoBuffer(seg, [{ positionSec: 0.25, buffer: reaction }]);

    expect(out.numberOfChannels).toBe(1);
    expect(out.length).toBe(SR + SR / 4);

    const cut = Math.floor(0.25 * SR);
    const data = out.getChannelData(0);
    expect(data[cut - 1]).toBeCloseTo(0.5);
    expect(data[cut]).toBeCloseTo(0.1); // channel 0 of reaction
    expect(data[cut + SR / 4 - 1]).toBeCloseTo(0.1);
    expect(data[cut + SR / 4]).toBeCloseTo(0.5);
    // No silent gaps anywhere
    for (let i = 0; i < data.length; i += 1000) {
      expect(data[i]).not.toBe(0);
    }
  });

  it('handles multiple reactions in order and clamps positions to segment bounds', () => {
    const seg = makeBuffer(2, SR, SR, [0.5, 0.5]);
    const r1 = makeBuffer(1, 100, SR, [0.1]);
    const r2 = makeBuffer(1, 200, SR, [0.2]);

    // Provide out of order; positionSec beyond the segment end gets clamped
    const out = spliceReactionsIntoBuffer(seg, [
      { positionSec: 5, buffer: r2 },
      { positionSec: 0.1, buffer: r1 },
    ]);

    expect(out.length).toBe(SR + 300);
    const data = out.getChannelData(0);
    const cut1 = Math.floor(0.1 * SR);
    expect(data[cut1]).toBeCloseTo(0.1);
    expect(data[cut1 + 100]).toBeCloseTo(0.5);
    // r2 clamped to segment end: last 200 samples are 0.2
    expect(data[out.length - 1]).toBeCloseTo(0.2);
    expect(data[out.length - 200]).toBeCloseTo(0.2);
    expect(data[out.length - 201]).toBeCloseTo(0.5);
  });

  it('returns the segment unchanged when there are no reactions', () => {
    const seg = makeBuffer(2, 1000, SR, [0.3, 0.4]);
    expect(spliceReactionsIntoBuffer(seg, [])).toBe(seg);
  });
});

describe('concatenateBuffers', () => {
  it('concatenates buffers with mismatched channel counts using the first buffer channel count (stereo first)', () => {
    const a = makeBuffer(2, 100, SR, [0.5, -0.5]);
    const b = makeBuffer(1, 50, SR, [0.25]); // mono, up-mixed to stereo

    const out = concatenateBuffers([a, b]);
    expect(out.numberOfChannels).toBe(2);
    expect(out.length).toBe(150);

    for (let ch = 0; ch < 2; ch++) {
      const data = out.getChannelData(ch);
      expect(data[0]).toBeCloseTo(ch === 0 ? 0.5 : -0.5);
      expect(data[99]).toBeCloseTo(ch === 0 ? 0.5 : -0.5);
      // Mono buffer duplicated to both channels
      expect(data[100]).toBeCloseTo(0.25);
      expect(data[149]).toBeCloseTo(0.25);
    }
  });

  it('concatenates buffers with mismatched channel counts (mono first, stereo second down-mixed)', () => {
    const a = makeBuffer(1, 100, SR, [0.5]);
    const b = makeBuffer(2, 50, SR, [0.1, 0.9]);

    const out = concatenateBuffers([a, b]);
    expect(out.numberOfChannels).toBe(1);
    expect(out.length).toBe(150);

    const data = out.getChannelData(0);
    expect(data[0]).toBeCloseTo(0.5);
    expect(data[99]).toBeCloseTo(0.5);
    expect(data[100]).toBeCloseTo(0.1); // channel 0 kept
    expect(data[149]).toBeCloseTo(0.1);
  });

  it('throws on an empty list', () => {
    expect(() => concatenateBuffers([])).toThrow();
  });
});

describe('audioBufferToWavBlob', () => {
  async function parseWav(blob: Blob) {
    const ab = await blob.arrayBuffer();
    const view = new DataView(ab);
    const str = (o: number, n: number) =>
      String.fromCharCode(...new Uint8Array(ab, o, n));
    return {
      totalBytes: ab.byteLength,
      riff: str(0, 4),
      riffSize: view.getUint32(4, true),
      wave: str(8, 4),
      audioFormat: view.getUint16(20, true),
      numChannels: view.getUint16(22, true),
      sampleRate: view.getUint32(24, true),
      byteRate: view.getUint32(28, true),
      blockAlign: view.getUint16(32, true),
      bitsPerSample: view.getUint16(34, true),
      dataSize: view.getUint32(40, true),
      firstSample: view.getInt16(44, true),
    };
  }

  it('writes a valid header for a 1-channel buffer', async () => {
    const frames = 1234;
    const buf = makeBuffer(1, frames, SR, [0.5]);
    const wav = await parseWav(audioBufferToWavBlob(buf));

    const expectedData = frames * 1 * 2;
    expect(wav.riff).toBe('RIFF');
    expect(wav.wave).toBe('WAVE');
    expect(wav.audioFormat).toBe(1);
    expect(wav.numChannels).toBe(1);
    expect(wav.sampleRate).toBe(SR);
    expect(wav.bitsPerSample).toBe(16);
    expect(wav.blockAlign).toBe(2);
    expect(wav.byteRate).toBe(SR * 2);
    expect(wav.dataSize).toBe(expectedData);
    expect(wav.riffSize).toBe(36 + expectedData);
    expect(wav.totalBytes).toBe(44 + expectedData);
    // DataView.setInt16 truncates toward zero: 0.5 * 0x7fff = 16383.5 → 16383
    expect(wav.firstSample).toBe(Math.trunc(0.5 * 0x7fff));
  });

  it('writes a valid header for a 2-channel buffer', async () => {
    const frames = 777;
    const buf = makeBuffer(2, frames, SR, [0.5, -0.5]);
    const wav = await parseWav(audioBufferToWavBlob(buf));

    const expectedData = frames * 2 * 2;
    expect(wav.numChannels).toBe(2);
    expect(wav.blockAlign).toBe(4);
    expect(wav.byteRate).toBe(SR * 4);
    expect(wav.dataSize).toBe(expectedData);
    expect(wav.riffSize).toBe(36 + expectedData);
    expect(wav.totalBytes).toBe(44 + expectedData);
  });

  it('interleaves stereo samples L R L R', async () => {
    const buf = makeBuffer(2, 4, SR, [0.5, -0.5]);
    const ab = await audioBufferToWavBlob(buf).arrayBuffer();
    const view = new DataView(ab);
    const L = Math.trunc(0.5 * 0x7fff);
    const R = -0.5 * 0x8000;
    for (let i = 0; i < 4; i++) {
      expect(view.getInt16(44 + i * 4, true)).toBe(L);
      expect(view.getInt16(44 + i * 4 + 2, true)).toBe(R);
    }
  });
});
