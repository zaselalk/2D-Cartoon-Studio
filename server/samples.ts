/** Voices that have been heard, kept in the user's own folder so that each is paid for only once. */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { sampleKey, sampleOf, type SampleOf, sampleWords } from '../src/ai/samples.ts';
import type { Price } from '../src/ai/types.ts';
import { aiChoiceSchema } from '../src/document/schema.ts';
import type { Ai } from './ai.ts';
import { HttpError } from './errors.ts';
import type { SettingsStore } from './settings.ts';

const kept = z.object({ source: z.string(), model: z.string(), voice: z.string(), language: z.string(), type: z.string() });
const asked = z.object({ choice: aiChoiceSchema, language: z.string().regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{1,8})*$/) });
export interface Sample extends Price { type: string; data: string }

export class SampleStore {
  private readonly folder: string;
  private readonly ai: Ai;
  private readonly settings: SettingsStore;
  /** Those being made, so that two presses are one request. */
  private readonly making = new Map<string, Promise<Sample>>();

  constructor(folder: string, ai: Ai, settings: SettingsStore) {
    this.folder = join(folder, 'samples');
    this.ai = ai;
    this.settings = settings;
  }

  private pathOf = (sample: SampleOf) => join(this.folder, createHash('sha256').update(sampleKey(sample)).digest('hex').slice(0, 32));

  /** The voices that can be heard without asking anyone. */
  async list(): Promise<SampleOf[]> {
    const names = await readdir(this.folder).catch(() => []);
    const all = await Promise.all(names.filter((n) => n.endsWith('.json')).map(async (n) => {
      try { return [kept.parse(JSON.parse(await readFile(join(this.folder, n), 'utf8')))]; } catch { return []; }
    }));
    return all.flat().map(({ type: _, ...sample }) => sample);
  }

  private async read(path: string): Promise<Sample | null> {
    try {
      const { type } = kept.parse(JSON.parse(await readFile(`${path}.json`, 'utf8')));
      return { type, data: (await readFile(`${path}.sound`)).toString('base64'), usd: 0 };
    } catch {
      return null;
    }
  }

  async get(body: unknown, signal: AbortSignal): Promise<Sample> {
    const parsed = asked.safeParse(body);
    if (!parsed.success) throw new HttpError(400, 'Choose a voice first.');
    const { choice, language } = parsed.data;
    const connection = (await this.settings.state()).connections.find((c) => c.id === choice.connection);
    if (!connection) throw new HttpError(400, 'That service is not set up on this computer.');
    const sample = sampleOf(connection, choice, language);
    const path = this.pathOf(sample);
    const found = await this.read(path);
    if (found) return found;
    const waiting = this.making.get(path);
    if (waiting) return waiting;
    const made = this.make(sample, path, choice, signal).finally(() => this.making.delete(path));
    this.making.set(path, made);
    return made;
  }

  private async make(sample: SampleOf, path: string, choice: z.infer<typeof aiChoiceSchema>, signal: AbortSignal): Promise<Sample> {
    const result = await this.ai.run({ job: 'voice', choice, input: sampleWords(sample.language) }, signal);
    if (result.kind !== 'speech' || !result.data) throw new HttpError(502, 'The service did not send any sound.');
    const { type, data, usd, estimated } = result;
    // It has been paid for, so not being able to keep it must not lose it.
    await this.keep(sample, path, type, Buffer.from(data, 'base64')).catch(() => {});
    return { type, data, usd, ...(estimated ? { estimated } : {}) };
  }

  private async keep(sample: SampleOf, path: string, type: string, sound: Buffer) {
    await mkdir(this.folder, { recursive: true });
    await writeFile(`${path}.sound`, sound);
    // The note comes last, so that a half-written sound is never taken for a sample.
    await writeFile(`${path}.tmp`, JSON.stringify({ ...sample, type }));
    await rename(`${path}.tmp`, `${path}.json`);
  }
}
