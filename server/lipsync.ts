/** Works out mouth shapes from recorded speech with Rhubarb Lip Sync, which runs offline. */
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { MOUTH_SHAPES } from '../src/document/schema.ts';
import { HttpError } from './errors.ts';

const run = promisify(execFile);
const LONGEST_MS = 180_000;

const requestSchema = z.object({
  language: z.string().max(40),
  text: z.string().max(2000),
  /** A 16-bit WAV file, in base64. */
  wav: z.string().max(15e6),
});
const outputSchema = z.object({ mouthCues: z.array(z.object({ start: z.number(), value: z.enum(MOUTH_SHAPES) })) });

export const rhubarbPath = (root: string) =>
  process.env.RHUBARB_PATH ?? join(root, 'tools', 'rhubarb', 'Rhubarb-Lip-Sync-1.14.0-Windows', 'rhubarb.exe');

export type MouthCues = { t: number; shape: (typeof MOUTH_SHAPES)[number] }[];

/** `cues` is null when Rhubarb is not set up or cannot make sense of the sound; the page then goes by loudness. */
export async function lipSync(program: string, body: unknown, signal: AbortSignal): Promise<{ cues: MouthCues | null }> {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, 'That is not a recording to lip-sync.');
  const { language, text, wav } = parsed.data;
  if (!await access(program).then(() => true, () => false)) return { cues: null };
  const folder = await mkdtemp(join(tmpdir(), 'studio-lipsync-'));
  try {
    await writeFile(join(folder, 'line.wav'), Buffer.from(wav, 'base64'));
    await writeFile(join(folder, 'line.txt'), text);
    // Word recognition only knows English. For other languages Rhubarb goes by the sounds alone.
    const english = /^en\b/i.test(language);
    await run(program, [
      '--machineReadable', '-f', 'json', '-r', english ? 'pocketSphinx' : 'phonetic', ...(english ? ['-d', 'line.txt'] : []), '-o', 'mouth.json', 'line.wav',
    ], { cwd: folder, signal, timeout: LONGEST_MS, windowsHide: true, maxBuffer: 10e6 });
    const { mouthCues } = outputSchema.parse(JSON.parse(await readFile(join(folder, 'mouth.json'), 'utf8')));
    const cues = mouthCues.map(({ start, value }) => ({ t: start, shape: value }));
    return { cues: cues.some((c) => c.shape !== 'X') ? cues : null };
  } catch (error) {
    if (signal.aborted) throw new HttpError(499, 'Cancelled.');
    console.error('Lip-sync failed:', error);
    return { cues: null };
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 3 });
  }
}
