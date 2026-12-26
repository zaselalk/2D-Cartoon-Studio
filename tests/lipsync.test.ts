import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { demo } from '../server/providers/demo';
import { lipSync, rhubarbPath } from '../server/lipsync';

const program = rhubarbPath(join(import.meta.dirname, '..'));
const { signal } = new AbortController();

/** Needs `npm run setup:lipsync`, and is never left out of the automatic checks. The recording is the sample that comes with Rhubarb. */
describe.skipIf(!existsSync(program) && !process.env.CI)('lip-sync with Rhubarb', () => {
  it.each([['en', 'pocketSphinx'], ['es', 'phonetic']])('gives mouth shapes in order for "%s" (%s)', async (language) => {
    const wav = (await readFile(join(dirname(program), 'extras', 'AdobeAfterEffects', 'demo', 'riddle.wav'))).toString('base64');
    const { cues } = await lipSync(program, { language, text: '', wav }, signal);
    expect(cues!.length).toBeGreaterThan(40);
    expect(new Set(cues!.map((c) => c.shape)).size).toBeGreaterThan(5);
    cues!.forEach((c, i) => expect(c.t).toBeGreaterThanOrEqual(cues![i - 1]?.t ?? 0));
  }, 60_000);

  it('takes the demo voice, and gives up quietly on a broken file', async () => {
    const { audio } = await demo.generateSpeech({} as never, { model: 'demo', text: 'Hello there, robot!', voice: 'middle' }, signal);
    expect((await lipSync(program, { language: 'fr', text: 'Hello', wav: audio.toString('base64') }, signal)).cues).not.toBeNull();
    expect(await lipSync(program, { language: 'en', text: 'Hello', wav: 'AAAA' }, signal)).toEqual({ cues: null });
  }, 60_000);
});
