/** Works offline and costs nothing: stand-in answers for trying the studio and for tests. */
import { crc32, deflateSync } from 'node:zlib';
import type { WordTime } from '../../src/ai/types.ts';
import { stemsOf } from '../../src/library/items.ts';
import { INPUT_MARK } from '../ask.ts';
import { demoThing } from './demoPictures.ts';
import { demoStory, FOUND } from './demoStory.ts';
import { wavFromPcm } from './media.ts';
import type { ProviderAdapter } from './types.ts';

const RELATED = ['vehicle car bus truck van train', 'doctor nurse hospital medicine clinic', 'king queen crown royal palace throne', 'food fruit bread cake sugar soda', 'animal cat dog lion bird elephant'].map(stemsOf);

/** The simplest value a JSON schema allows, or its own example if it has one. */
export function sampleOf(schema: any): unknown {
  if (schema.examples?.length) return schema.examples[0];
  if ('const' in schema) return schema.const;
  if (schema.enum) return schema.enum[0];
  const options = schema.anyOf ?? schema.oneOf;
  if (options) return sampleOf(options[0]);
  switch (schema.type) {
    case 'object': return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([key, value]) => [key, sampleOf(value)]));
    case 'array': return Array.from({ length: Math.max(1, schema.minItems ?? 0) }, () => sampleOf(schema.items ?? {}));
    case 'integer':
    case 'number': return Math.max(0, schema.minimum ?? 0);
    case 'boolean': return false;
    case 'null': return null;
    default: return 'This line comes from the demo, not from AI.';
  }
}

const RATE = 24_000;
const PITCHES: Record<string, number> = { low: 120, middle: 180, high: 260 };

/** A wordless mumble with a syllable for every few letters, so timing and mouths have something to follow. */
function mumble(text: string, voice: string): { audio: Buffer; words: WordTime[] } {
  const base = PITCHES[voice] ?? PITCHES.middle;
  const samples: number[] = [];
  const words: WordTime[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const start = samples.length / RATE;
    const syllables = Math.max(1, Math.round(word.length / 3));
    for (let s = 0; s < syllables; s += 1) {
      const code = word.charCodeAt(Math.min(word.length - 1, s * 3));
      const pitch = base * (0.88 + (code % 9) * 0.035);
      // Two resonances that change with the letter sound a little like vowels.
      const vowel = [400 + (code % 5) * 110, 1100 + (code % 7) * 220];
      const length = Math.round(RATE * 0.15);
      for (let i = 0; i < length; i += 1) {
        const t = i / RATE;
        const envelope = Math.sin((Math.PI * i) / length) ** 0.6;
        let value = 0;
        for (let h = 1; h * pitch < 3400; h += 1) {
          const f = h * pitch;
          const weight = 0.12 / h + Math.exp(-(((f - vowel[0]) / 140) ** 2)) + 0.5 * Math.exp(-(((f - vowel[1]) / 200) ** 2));
          value += Math.sin(2 * Math.PI * f * t) * weight;
        }
        samples.push(value * envelope * 0.16);
      }
    }
    words.push({ text: word, start, end: samples.length / RATE });
    for (let i = 0; i < RATE * (/[.,!?]$/.test(word) ? 0.22 : 0.05); i += 1) samples.push(0);
  }
  const pcm = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32_000), i * 2));
  return { audio: wavFromPcm(pcm, RATE), words };
}

export function png(width: number, height: number, colorAt: (x: number, y: number) => [number, number, number]): Buffer {
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) rows.set(colorAt(x / width, y / height), y * (1 + width * 3) + 1 + x * 3);
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Hills under a sky, tinted by the prompt so that different scenes look different. */
function hills(prompt: string, aspectRatio: string): Buffer {
  const seed = [...prompt].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);
  const [w, h] = aspectRatio.split(':').map(Number);
  const unit = 720 / Math.min(w, h);
  const tint = (seed % 60) - 30;
  return png(Math.round(w * unit), Math.round(h * unit), (x, y) => {
    const near = 0.72 + 0.02 * Math.sin(x * 7 + seed);
    const far = 0.6 + 0.05 * Math.sin(x * 5 + seed * 0.7);
    if (y > near) return [110 + tint, 180, 95];
    if (y > far) return [150 + tint, 205, 140];
    return [165 + tint + y * 90, 205 + y * 40, 235];
  });
}

export const demo: ProviderAdapter = {
  info: { id: 'demo', label: 'Demo', about: 'Offline and free. Gives stand-in answers, not real AI.', fields: [] },
  test: async () => 'Always ready. The demo works offline.',
  listModels: async (_connection, kind) => [{
    id: 'demo', name: 'Demo', free: true, price: 'Free', structured: true,
    ...(kind === 'speech' ? { voices: Object.keys(PITCHES).map((v) => ({ id: v })), wordTimes: true } : {}),
  }],
  generateText: async (_connection, { schema, messages }) => {
    if (!schema) return { text: 'This text comes from the demo, not from AI.', used: { usd: 0 } };
    const material = messages.find((m) => m.role === 'user')?.content.split(INPUT_MARK)[1];
    return { text: JSON.stringify((material && demoStory(schema.name, JSON.parse(material))) ?? sampleOf(schema.schema)), used: { usd: 0 } };
  },
  /** Knows words, and a few that belong together. */
  embed: async (_connection, { texts }) => ({
    used: { usd: 0 },
    vectors: texts.map(({ title = '', text }) => {
      const vector = Array.from({ length: 256 }, () => 0);
      for (const w of stemsOf(`${title} ${text}`)) {
        vector[crc32(w) % 248] += 1;
        const group = RELATED.findIndex((g) => g.includes(w));
        if (group >= 0) vector[248 + group] += 1;
      }
      return vector;
    }),
  }),
  search: async () => ({ ...FOUND, used: { usd: 0 } }),
  generateSpeech: async (_connection, { text, voice }) => ({ ...mumble(text, voice ?? 'middle'), type: 'audio/wav', used: { usd: 0 } }),
  generateImage: async (_connection, { prompt, aspectRatio }) => ({ image: demoThing(prompt) ?? hills(prompt, aspectRatio), type: 'image/png', used: { usd: 0 } }),
};
