/** A small, valid mono 16-bit WAV — used to drive the file input in tests. */
export function sineWav(hz: number, seconds = 1, sampleRate = 22_050): Buffer {
  const frames = Math.floor(seconds * sampleRate);
  const bytesPerSample = 2;
  const dataSize = frames * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * bytesPerSample, 28); // byte rate
  buffer.writeUInt16LE(bytesPerSample, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < frames; i++) {
    const value = Math.round(Math.sin((2 * Math.PI * hz * i) / sampleRate) * 0.5 * 32767);
    buffer.writeInt16LE(value, 44 + i * bytesPerSample);
  }
  return buffer;
}
