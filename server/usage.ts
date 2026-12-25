/**
 * The record of every AI request that may have cost something, one line each. It is kept in the
 * user's own folder, so that it outlives the cartoons and is not shared with them.
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { TypicalUse, TypicalWait, UsageEntry } from '../src/ai/types.ts';

const amount = z.number().min(0).optional();
const entrySchema = z.object({
  at: z.iso.datetime(), job: z.string(), model: z.string(), service: z.string().optional(),
  project: z.object({ id: z.string(), name: z.string() }).optional(),
  usd: z.number().nullable(), estimated: z.boolean().optional(),
  used: z.object({ input: amount, output: amount, thinking: amount, cached: amount, pictures: amount, seconds: amount, characters: amount }).optional(),
  ended: z.enum(['failed', 'cancelled']).optional(),
  made: z.number().min(1).optional(),
  ms: amount,
});

const middle = (all: number[]) => {
  const sorted = all.toSorted((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};

/** Fewer requests than this say little about the next one. */
const ENOUGH = 3;

/**
 * The middle price of earlier requests, which one unusual answer does not change the way it would
 * an average. Voices are left out: what they cost depends on how long the line is.
 */
export function typicalUse(entries: UsageEntry[]): TypicalUse {
  const prices = new Map<string, Map<string, number[]>>();
  for (const { job, model, usd, used, ended, made = 1 } of entries) {
    if (usd === null || ended || job === 'voice') continue;
    const models = prices.get(job) ?? new Map<string, number[]>();
    prices.set(job, models.set(model, [...models.get(model) ?? [], usd / Math.max(1, used?.pictures ?? 1, made)]));
  }
  return Object.fromEntries([...prices].map(([job, models]) => [
    job, Object.fromEntries([...models].filter(([, all]) => all.length >= ENOUGH).map(([model, all]) => [model, middle(all)])),
  ]));
}

/** The middle time, in seconds, that earlier requests took. Even a single one tells a slow model from a quick one. */
export function typicalWait(entries: UsageEntry[]): TypicalWait {
  const times = new Map<string, Map<string, number[]>>();
  for (const { job, model, ms, ended } of entries) {
    if (ms === undefined || ended || job === 'voice') continue;
    const models = times.get(job) ?? new Map<string, number[]>();
    times.set(job, models.set(model, [...models.get(model) ?? [], ms / 1000]));
  }
  return Object.fromEntries([...times].map(([job, models]) => [job, Object.fromEntries([...models].map(([model, all]) => [model, Math.round(middle(all))]))]));
}

export class UsageLog {
  private readonly folder: string;
  private readonly file: string;

  constructor(folder: string) {
    this.folder = folder;
    this.file = join(folder, 'usage.jsonl');
  }

  /** Never fails: an answer that was paid for matters more than the note of it. */
  async add(entry: UsageEntry): Promise<void> {
    try {
      await mkdir(this.folder, { recursive: true });
      // Starting with the line break keeps an entry whole even if the one before was cut short.
      await appendFile(this.file, `\n${JSON.stringify(entry)}`, { mode: 0o600 });
    } catch (error) {
      console.error('[studio] Could not note what an AI request used:', error);
    }
  }

  async read(): Promise<UsageEntry[]> {
    const text = await readFile(this.file, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    return text.split('\n').flatMap((line) => {
      if (!line.trim()) return [];
      try {
        return [entrySchema.parse(JSON.parse(line))];
      } catch {
        // One damaged line should not hide the others.
        return [];
      }
    });
  }
}
