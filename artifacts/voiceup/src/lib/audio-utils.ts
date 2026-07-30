import type { LiveReaction } from '@/hooks/use-live-react';

// ── Existing WAV encoder (kept for backward-compat) ──────────────────────────

export function createWavFile(audioBuffers: AudioBuffer[]): Blob {
  if (audioBuffers.length === 0) return new Blob([], { type: 'audio/wav' });
  const sampleRate = audioBuffers[0].sampleRate;
  const numChannels = audioBuffers[0].numberOfChannels;

  // Build per-channel Float32 arrays, then interleave into one
  let totalFrames = 0;
  for (const buf of audioBuffers) totalFrames += buf.length;

  // Write interleaved samples: L0 R0 L1 R1 ...
  const interleaved = new Float32Array(totalFrames * numChannels);
  let frameOffset = 0;
  for (const buf of audioBuffers) {
    const channels = Array.from({ length: numChannels }, (_, ch) => buf.getChannelData(ch));
    for (let i = 0; i < buf.length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        interleaved[(frameOffset + i) * numChannels + ch] = channels[ch][i];
      }
    }
    frameOffset += buf.length;
  }

  return new Blob([encodeWAV(interleaved, numChannels, sampleRate)], { type: 'audio/wav' });
}

function encodeWAV(samples: Float32Array, numChannels: number, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };

  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

// ── New audio utilities ───────────────────────────────────────────────────────

function makeAudioContext(): AudioContext {
  return new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
}

/** Decode a Blob into an AudioBuffer at 44100 Hz. */
export async function blobToAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  const ctx = makeAudioContext();
  const ab = await blob.arrayBuffer();
  const buffer = await ctx.decodeAudioData(ab);
  await ctx.close();
  return buffer;
}

/** Fetch a URL and decode into an AudioBuffer. */
export async function fetchAndDecodeAudio(url: string): Promise<AudioBuffer> {
  const ctx = makeAudioContext();
  const res = await fetch(url);
  const ab = await res.arrayBuffer();
  const buffer = await ctx.decodeAudioData(ab);
  await ctx.close();
  return buffer;
}

/**
 * Slice a segment from a full AudioBuffer.
 * endSec = null means "to the end".
 */
export function extractSegment(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number | null,
): AudioBuffer {
  const sr = buffer.sampleRate;
  const nch = buffer.numberOfChannels;
  const startSample = Math.max(0, Math.floor(startSec * sr));
  const endSample = endSec !== null
    ? Math.min(Math.ceil(endSec * sr), buffer.length)
    : buffer.length;
  const length = Math.max(1, endSample - startSample);

  // OfflineAudioContext is only used to get createBuffer; we never render it
  const ctx = new OfflineAudioContext(nch, length, sr);
  const out = ctx.createBuffer(nch, length, sr);
  for (let ch = 0; ch < nch; ch++) {
    const src = buffer.getChannelData(ch);
    out.getChannelData(ch).set(src.subarray(startSample, startSample + length));
  }
  return out;
}

/**
 * Splice reaction clips into a segment buffer at their respective positions.
 * Reactions are sorted by positionSec (relative to segment start).
 * The output buffer is: seg[0..p1] + reaction1 + seg[p1..p2] + reaction2 + ...
 */
export function spliceReactionsIntoBuffer(
  segBuffer: AudioBuffer,
  reactions: Array<{ positionSec: number; buffer: AudioBuffer }>,
): AudioBuffer {
  if (reactions.length === 0) return segBuffer;

  const sr = segBuffer.sampleRate;
  const nch = segBuffer.numberOfChannels;
  const sorted = [...reactions].sort((a, b) => a.positionSec - b.positionSec);

  // Calculate total output length
  let totalLen = segBuffer.length;
  for (const r of sorted) {
    const rBuf = normaliseChannels(r.buffer, nch, sr);
    totalLen += rBuf.length;
  }

  const ctx = new OfflineAudioContext(nch, totalLen, sr);
  const out = ctx.createBuffer(nch, totalLen, sr);

  let writeOff = 0;
  let readOff = 0;

  for (const reaction of sorted) {
    const cutSample = Math.min(
      Math.max(0, Math.floor(reaction.positionSec * sr)),
      segBuffer.length,
    );
    const chunkLen = cutSample - readOff;

    if (chunkLen > 0) {
      for (let ch = 0; ch < nch; ch++) {
        const src = segBuffer.getChannelData(ch);
        out.getChannelData(ch).set(src.subarray(readOff, readOff + chunkLen), writeOff);
      }
      writeOff += chunkLen;
      readOff += chunkLen;
    }

    const rBuf = normaliseChannels(reaction.buffer, nch, sr);
    for (let ch = 0; ch < nch; ch++) {
      out.getChannelData(ch).set(rBuf.getChannelData(ch), writeOff);
    }
    writeOff += rBuf.length;
  }

  // Remaining original
  if (readOff < segBuffer.length) {
    const remaining = segBuffer.length - readOff;
    for (let ch = 0; ch < nch; ch++) {
      const src = segBuffer.getChannelData(ch);
      out.getChannelData(ch).set(src.subarray(readOff, readOff + remaining), writeOff);
    }
  }

  return out;
}

/** Concatenate a list of AudioBuffers sequentially. */
export function concatenateBuffers(buffers: AudioBuffer[]): AudioBuffer {
  if (buffers.length === 0) throw new Error('No buffers to concatenate');
  const sr = buffers[0].sampleRate;
  const nch = buffers[0].numberOfChannels;
  let totalLen = 0;
  for (const b of buffers) totalLen += b.length;

  const ctx = new OfflineAudioContext(nch, Math.max(1, totalLen), sr);
  const out = ctx.createBuffer(nch, Math.max(1, totalLen), sr);
  let off = 0;
  for (const b of buffers) {
    const norm = normaliseChannels(b, nch, sr);
    for (let ch = 0; ch < nch; ch++) {
      out.getChannelData(ch).set(norm.getChannelData(ch), off);
    }
    off += norm.length;
  }
  return out;
}

/** Ensure an AudioBuffer has the right channel count (up/down-mix to mono or stereo). */
function normaliseChannels(buf: AudioBuffer, targetCh: number, sr: number): AudioBuffer {
  if (buf.numberOfChannels === targetCh) return buf;
  const ctx = new OfflineAudioContext(targetCh, buf.length, sr);
  const out = ctx.createBuffer(targetCh, buf.length, sr);
  for (let ch = 0; ch < targetCh; ch++) {
    const srcCh = Math.min(ch, buf.numberOfChannels - 1);
    out.getChannelData(ch).set(buf.getChannelData(srcCh));
  }
  return out;
}

/** Encode an AudioBuffer to a WAV Blob with proper interleaved PCM. */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const nch = buffer.numberOfChannels;
  const sr = buffer.sampleRate;
  const frames = buffer.length;
  const byteCount = frames * nch * 2;
  const ab = new ArrayBuffer(44 + byteCount);
  const view = new DataView(ab);
  const write = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };

  write(0, 'RIFF');
  view.setUint32(4, 36 + byteCount, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, nch, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * nch * 2, true);
  view.setUint16(32, nch * 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, byteCount, true);

  const channels = Array.from({ length: nch }, (_, ch) => buffer.getChannelData(ch));
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < nch; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

// ── Three-variant builders ────────────────────────────────────────────────────

async function decodeReactions(
  reactions: LiveReaction[],
  audioCtx: AudioContext,
  segmentStartSec: number,
): Promise<Array<{ positionSec: number; buffer: AudioBuffer }>> {
  return Promise.all(
    reactions.map(async (r) => {
      const ab = await r.blob.arrayBuffer();
      const buf = await audioCtx.decodeAudioData(ab);
      return { positionSec: Math.max(0, r.playbackPosition - segmentStartSec), buffer: buf };
    }),
  );
}

/**
 * Variant 1 — original segment audio with reactions spliced in at their positions.
 */
export async function buildReactionsMix(
  audioUrl: string,
  segmentStart: number,
  segmentEnd: number | null,
  reactions: LiveReaction[],
): Promise<Blob> {
  const ctx = makeAudioContext();
  const res = await fetch(audioUrl);
  const ab = await res.arrayBuffer();
  const originalBuffer = await ctx.decodeAudioData(ab);
  const segBuffer = extractSegment(originalBuffer, segmentStart, segmentEnd);

  if (reactions.length === 0) {
    await ctx.close();
    return audioBufferToWavBlob(segBuffer);
  }

  const reactionBuffers = await decodeReactions(reactions, ctx, segmentStart);
  await ctx.close();
  const merged = spliceReactionsIntoBuffer(segBuffer, reactionBuffers);
  return audioBufferToWavBlob(merged);
}

/**
 * Variant 3 — original segment + reactions at their positions + response appended.
 */
export async function buildCombinedAudio(
  audioUrl: string,
  segmentStart: number,
  segmentEnd: number | null,
  reactions: LiveReaction[],
  responseBlob: Blob | null,
): Promise<Blob> {
  const ctx = makeAudioContext();
  const res = await fetch(audioUrl);
  const ab = await res.arrayBuffer();
  const originalBuffer = await ctx.decodeAudioData(ab);
  const segBuffer = extractSegment(originalBuffer, segmentStart, segmentEnd);

  let withReactions: AudioBuffer;
  if (reactions.length > 0) {
    const reactionBuffers = await decodeReactions(reactions, ctx, segmentStart);
    withReactions = spliceReactionsIntoBuffer(segBuffer, reactionBuffers);
  } else {
    withReactions = segBuffer;
  }

  if (!responseBlob) {
    await ctx.close();
    return audioBufferToWavBlob(withReactions);
  }

  const responseAb = await responseBlob.arrayBuffer();
  const responseBuffer = await ctx.decodeAudioData(responseAb);
  await ctx.close();

  const combined = concatenateBuffers([withReactions, responseBuffer]);
  return audioBufferToWavBlob(combined);
}

/** Download a Blob as a file. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Share or download a Blob (native share sheet on mobile, download on desktop). */
export async function shareOrDownloadBlob(blob: Blob, filename: string, title: string) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title });
  } else {
    downloadBlob(blob, filename);
  }
}
