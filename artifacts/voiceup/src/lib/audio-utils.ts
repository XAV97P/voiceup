export function createWavFile(audioBuffers: AudioBuffer[]): Blob {
  const sampleRate = audioBuffers[0]?.sampleRate || 44100;
  const numChannels = audioBuffers[0]?.numberOfChannels || 1;
  let totalLength = 0;
  for (const buffer of audioBuffers) {
    totalLength += buffer.length;
  }

  const resultBuffer = new Float32Array(totalLength * numChannels);
  let offset = 0;
  for (const buffer of audioBuffers) {
    for (let channel = 0; channel < numChannels; channel++) {
      const channelData = buffer.getChannelData(channel);
      for (let i = 0; i < channelData.length; i++) {
        resultBuffer[offset * numChannels + channel * numChannels + i] = channelData[i];
      }
    }
    offset += buffer.length;
  }

  const wavBuffer = encodeWAV(resultBuffer, numChannels, sampleRate);
  return new Blob([wavBuffer], { type: 'audio/wav' });
}

function encodeWAV(samples: Float32Array, numChannels: number, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (view: DataView, offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  const floatTo16BitPCM = (output: DataView, offset: number, input: Float32Array) => {
    for (let i = 0; i < input.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, input[i]));
      output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
  };

  floatTo16BitPCM(view, 44, samples);
  return buffer;
}
