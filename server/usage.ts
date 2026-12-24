/**
 * The record of every AI request that may have cost something, one line each. It is kept in the
 * user's own folder, so that it outlives the cartoons and is not shared with them.
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { UsageEntry } from '../src/ai/types.ts';

const amount = z.number().min(0).optional();
const entrySchema = z.object({
  at: z.iso.datetime(), job: z.string(), model: z.string(), service: z.string().optional(),
  project: z.object({ id: z.string(), name: z.string() }).optional(),
  usd: z.number().nullable(), estimated: z.boolean().optional(),
  used: z.object({ input: amount, output: amount, thinking: amount, cached: amount, pictures: amount, seconds: amount, characters: amount }).optional(),
  ended: z.enum(['failed', 'cancelled']).optional(),
});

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
