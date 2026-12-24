/** Finds what is close in meaning in a large library. What a service made of each item is kept in one file beside them, so that it is asked only once. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import type { AiChoice } from '../src/document/schema.ts';
import { aiChoiceSchema } from '../src/document/schema.ts';
import { type LibraryEntry, MANY } from '../src/library/items.ts';
import type { Ai } from './ai.ts';
import { HttpError } from './errors.ts';
import type { ProjectStore } from './projects.ts';
import type { SettingsStore } from './settings.ts';

/** Services take several at once, but not all say how many. */
const AT_ONCE = 50;
const LONGEST = 2000;

const kept = z.object({ model: z.string(), items: z.record(z.string(), z.object({ text: z.string(), vector: z.string() })) });
type Kept = z.infer<typeof kept>;
const chosen = z.object({ choice: aiChoiceSchema.nullable() });
const asked = z.object({ words: z.string().trim().min(1).max(20_000) });

const textOf = (e: LibraryEntry) => ({ title: e.name, text: [e.about, e.more].filter(Boolean).join('. ').slice(0, LONGEST) });
const markOf = (e: LibraryEntry) => createHash('sha256').update(JSON.stringify(textOf(e))).digest('hex').slice(0, 16);
/** All of one length, so that the longest texts do not win. */
function evened(vector: number[]): Float32Array {
  const length = Math.hypot(...vector) || 1;
  return Float32Array.from(vector, (n) => n / length);
}
const written = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64');
function unwritten(text: string): Float32Array {
  const bytes = Uint8Array.from(Buffer.from(text, 'base64'));
  return new Float32Array(bytes.buffer, 0, bytes.length >> 2);
}
const closeness = (a: Float32Array, b: Float32Array) => (a.length === b.length ? a.reduce((sum, n, i) => sum + n * b[i], 0) : -1);

export class VectorStore {
  private readonly file: string;
  private readonly library: ProjectStore;
  private readonly ai: Ai;
  private readonly settings: SettingsStore;
  private last: Promise<unknown> = Promise.resolve();

  constructor(file: string, library: ProjectStore, ai: Ai, settings: SettingsStore) {
    this.file = file;
    this.library = library;
    this.ai = ai;
    this.settings = settings;
  }

  /** The same model at another address may be another one. */
  private async sourceOf({ connection, model }: AiChoice): Promise<string> {
    const { provider, config } = await this.settings.connection(connection);
    return [provider, config.baseUrl ?? '', model].join(' ');
  }

  private async read(model: string): Promise<Kept['items']> {
    try {
      const found = kept.parse(JSON.parse(await readFile(this.file, 'utf8')));
      return found.model === model ? found.items : {};
    } catch {
      // It can always be made again.
      return {};
    }
  }

  private async write(all: Kept): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(`${this.file}.tmp`, JSON.stringify(all));
    await rename(`${this.file}.tmp`, this.file);
  }

  /** Asks about items that are new or say something else now. One at a time, so that two searches do not ask twice. */
  private upToDate(choice: AiChoice, signal: AbortSignal): Promise<Map<string, Float32Array>> {
    const work = async () => {
      const [model, entries] = [await this.sourceOf(choice), await this.library.listItems()];
      const known = await this.read(model);
      const items = Object.fromEntries(entries.flatMap((e) => (known[e.id]?.text === markOf(e) ? [[e.id, known[e.id]]] : [])));
      const missing = entries.filter((e) => !items[e.id]);
      for (let i = 0; i < missing.length; i += AT_ONCE) {
        const some = missing.slice(i, i + AT_ONCE);
        const vectors = await this.ai.embed(choice, some.map(textOf), false, signal);
        some.forEach((e, n) => { items[e.id] = { text: markOf(e), vector: written(evened(vectors[n])) }; });
        // Written each time, because it has been paid for even if the next one fails.
        await this.write({ model, items });
      }
      return new Map(entries.map((e) => [e.id, unwritten(items[e.id].vector)]));
    };
    const result = this.last.then(work, work);
    this.last = result.catch(() => {});
    return result;
  }

  /** Turns it on once every item has been read, or with null turns it off. */
  async choose(body: unknown, signal: AbortSignal): Promise<object> {
    const parsed = chosen.safeParse(body);
    if (!parsed.success) throw new HttpError(400, 'Choose a service and a model.');
    const { choice } = parsed.data;
    if (choice) await this.upToDate(choice, signal);
    return this.settings.chooseMatcher(choice);
  }

  /** The ids of all items, the closest first, or null where words alone will do. */
  async match(body: unknown, signal: AbortSignal): Promise<{ ids: string[] | null }> {
    const parsed = asked.safeParse(body);
    if (!parsed.success) throw new HttpError(400, 'Say what to look for.');
    const { matcher } = await this.settings.state();
    if (!matcher) return { ids: null };
    const items = await this.upToDate(matcher, signal);
    if (items.size < MANY) return { ids: null };
    const [vector] = await this.ai.embed(matcher, [{ text: parsed.data.words.slice(0, LONGEST) }], true, signal);
    const wanted = evened(vector);
    return { ids: [...items].map(([id, v]) => ({ id, close: closeness(wanted, v) })).sort((a, b) => b.close - a.close).map((x) => x.id) };
  }
}
