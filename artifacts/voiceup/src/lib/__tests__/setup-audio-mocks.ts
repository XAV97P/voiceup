// Minimal AudioBuffer / OfflineAudioContext stubs for Node-based unit tests.
// Only the APIs used by audio-utils.ts are implemented.

export class FakeAudioBuffer {
  readonly sampleRate: number;
  readonly length: number;
  readonly numberOfChannels: number;
  private channels: Float32Array[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  get duration(): number {
    return this.length / this.sampleRate;
  }

  getChannelData(ch: number): Float32Array {
    if (ch < 0 || ch >= this.numberOfChannels) {
      throw new Error(`Channel index ${ch} out of range`);
    }
    return this.channels[ch];
  }
}

class FakeOfflineAudioContext {
  constructor(
    public numberOfChannels: number,
    public length: number,
    public sampleRate: number,
  ) {}

  createBuffer(numberOfChannels: number, length: number, sampleRate: number): FakeAudioBuffer {
    return new FakeAudioBuffer(numberOfChannels, length, sampleRate);
  }
}

(globalThis as unknown as { OfflineAudioContext: unknown }).OfflineAudioContext =
  FakeOfflineAudioContext;

/** Helper to create a buffer pre-filled per channel with a constant value. */
export function makeBuffer(
  numberOfChannels: number,
  length: number,
  sampleRate: number,
  fillPerChannel?: number[],
): AudioBuffer {
  const buf = new FakeAudioBuffer(numberOfChannels, length, sampleRate);
  if (fillPerChannel) {
    for (let ch = 0; ch < numberOfChannels; ch++) {
      buf.getChannelData(ch).fill(fillPerChannel[ch] ?? 0);
    }
  }
  return buf as unknown as AudioBuffer;
}
