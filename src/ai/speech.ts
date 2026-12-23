/** Makes a recording into a take: how long it is, and what the mouth does. */
import { lipSync } from '../api';
import type { MouthShape } from '../document/schema';

/** Rhubarb works at this rate itself, so sending more would only be slower. */
const RATE = 16_000;
const FRAME = 0.04;

type Mouth = { t: number; shape: MouthShape }[];

/** Loudness of each short stretch, against the loudest. */
function levels(samples: Float32Array, rate: number): number[] {
  const size = Math.round(rate * FRAME);
  const out = Array.from({ length: Math.ceil(samples.length / size) }, (_, i) => {
    const part = samples.subarray(i * size, (i + 1) * size);
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  });
  const loudest = Math.max(...out, 1e-6);
  return out.map((v) => v / loudest);
}

/** Opens the mouth further the louder it gets. For when there is no lip-sync. */
export function mouthFromLoudness(samples: Float32Array, rate: number): Mouth {
  const mouth: Mouth = [];
  levels(samples, rate).forEach((level, i) => {
    const shape = level < 0.06 ? 'X' : level < 0.2 ? 'B' : level < 0.5 ? 'C' : 'D';
    if (mouth.at(-1)?.shape !== shape) mouth.push({ t: Math.round(i * FRAME * 1000) / 1000, shape });
  });
  return mouth;
}

/** Where the talking stops. Many voices leave a second of silence behind it, which would slow every scene down. */
export function speechEnd(samples: Float32Array, rate: number): number {
  const last = levels(samples, rate).findLastIndex((v) => v > 0.02);
  return Math.min(samples.length / rate, (last + 1) * FRAME + 0.12);
}

export function wavOf(samples: Float32Array, rate: number): Uint8Array {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true));
  return new Uint8Array(view.buffer);
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}

export async function readSpeech(
  file: ArrayBuffer, text: string, language: string, signal: AbortSignal,
): Promise<{ duration: number; fileDuration: number; mouth: Mouth }> {
  // Decoding into a one-channel context at this rate also mixes down and resamples.
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file).catch(() => {
    throw new Error('The voice service sent a sound this app cannot read. Try another model.');
  });
  const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  const samples = channels.length === 1 ? channels[0] : channels[0].map((_, i) => channels.reduce((sum, c) => sum + c[i], 0) / channels.length);
  // The recording is already paid for, so trouble with the mouth must not lose it.
  const { cues } = await lipSync({ language, text, wav: base64(wavOf(samples, RATE)) }, signal).catch((error) => {
    if (signal.aborted) throw error;
    return { cues: null };
  });
  const duration = Math.max(0.1, Math.round(speechEnd(samples, RATE) * 1000) / 1000);
  const mouth = (cues ?? mouthFromLoudness(samples, RATE)).filter((m) => m.t < duration);
  return { duration, fileDuration: sound.duration, mouth };
}
