/** Turns what services send back into files the studio can store. */
import { ProviderError } from '../errors.ts';

/** Wraps raw 16-bit mono samples in a WAV header. */
export function wavFromPcm(samples: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

/** How long a WAV made of plain samples plays. Undefined for anything else. */
export function wavSeconds(data: Buffer): number | undefined {
  if (data.length <= 44 || !starts(data, 'RIFF') || !starts(data, 'data', 36)) return undefined;
  const bytesPerSecond = data.readUInt32LE(28);
  return bytesPerSecond > 0 ? (data.length - 44) / bytesPerSecond : undefined;
}

const starts = (data: Buffer, text: string, at = 0) => data.subarray(at, at + text.length).toString('latin1') === text;

/** Goes by the bytes first, because services often mislabel sound. */
export function asAudio(service: string, data: Buffer, declared: string): { audio: Buffer; type: string } {
  if (data.length === 0) throw new ProviderError(200, `${service} sent an empty recording.`);
  if (starts(data, 'RIFF') && starts(data, 'WAVE', 8)) return { audio: data, type: 'audio/wav' };
  if (starts(data, 'OggS')) return { audio: data, type: 'audio/ogg' };
  if (starts(data, 'fLaC')) return { audio: data, type: 'audio/flac' };
  if (/pcm|l16|basic|octet-stream/i.test(declared)) {
    // 24 kHz is what speech services use when they do not say.
    return { audio: wavFromPcm(data, Number(/rate=(\d+)/i.exec(declared)?.[1] ?? 24_000)), type: 'audio/wav' };
  }
  if (starts(data, 'ID3') || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0)) return { audio: data, type: 'audio/mpeg' };
  throw new ProviderError(200, `${service} sent sound in a format the studio cannot use (${declared || 'unknown'}).`);
}

export function asImage(service: string, data: Buffer): { image: Buffer; type: string } {
  if (data[0] === 0x89 && starts(data, 'PNG', 1)) return { image: data, type: 'image/png' };
  if (data[0] === 0xff && data[1] === 0xd8) return { image: data, type: 'image/jpeg' };
  if (starts(data, 'RIFF') && starts(data, 'WEBP', 8)) return { image: data, type: 'image/webp' };
  throw new ProviderError(200, `${service} did not send a PNG, JPEG or WebP picture. Try another model.`);
}
