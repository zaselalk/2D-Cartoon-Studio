/**
 * AI connections, kept in the user's own folder rather than
 * with the projects, so that sharing a project never shares a key.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { AiState, ConnectionInfo } from '../src/ai/types.ts';
import { demoChoice } from '../src/ai/choices.ts';
import { AI_JOBS, type AiChoice, aiChoiceSchema } from '../src/document/schema.ts';
import { HttpError } from './errors.ts';
import type { Connection, ProviderAdapter } from './providers/types.ts';

const connectionSchema = z.object({
  id: z.string().min(1), provider: z.string(), label: z.string().min(1), config: z.record(z.string(), z.string()),
});
const settingsSchema = z.object({
  version: z.literal(1),
  connections: z.array(connectionSchema),
  /** From when all cartoons shared their models. Kept for cartoons that have not been opened since. */
  jobs: z.partialRecord(z.enum(AI_JOBS), aiChoiceSchema),
  lastWriter: aiChoiceSchema.optional(),
  matcher: aiChoiceSchema.optional(),
});
type Settings = z.infer<typeof settingsSchema>;

const inputSchema = z.object({
  provider: z.string().max(80),
  label: z.string().trim().min(1, 'Give the connection a name.').max(80),
  config: z.record(z.string().max(80), z.string().max(2000)),
});

const DEMO: Connection = { id: 'demo', provider: 'demo', label: 'Demo', config: {} };
const SHARED_JOBS = ['writer', 'director', 'translator', 'voice', 'background'] as const;

/** On this computer or the home network, where https is rare. */
const isNearby = (host: string) =>
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(host) || /\.(local|localhost)$/.test(host);

export class SettingsStore {
  private last: Promise<unknown> = Promise.resolve();
  private readonly folder: string;
  readonly providers: ProviderAdapter[];

  constructor(folder: string, providers: ProviderAdapter[]) {
    this.folder = folder;
    this.providers = providers;
  }

  adapter(id: string): ProviderAdapter {
    const found = this.providers.find((p) => p.info.id === id);
    if (!found) throw new HttpError(400, 'This version of the studio does not have that provider.');
    return found;
  }

  private async read(): Promise<Settings> {
    const file = join(this.folder, 'settings.json');
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, connections: [], jobs: {} };
      throw error;
    }
    try {
      return settingsSchema.parse(JSON.parse(text));
    } catch {
      // Starting afresh here would wipe the keys at the next save.
      throw new HttpError(500, `The AI settings file is damaged. Fix or delete it: ${file}`);
    }
  }

  /** Changes run one after another, each on the latest settings. */
  private change<T>(edit: (settings: Settings) => T): Promise<T> {
    const work = async () => {
      const settings = await this.read();
      const result = edit(settings);
      await mkdir(this.folder, { recursive: true });
      const file = join(this.folder, 'settings.json');
      const temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(settings, null, 2), { mode: 0o600 });
        await rename(temporary, file);
      } finally {
        await rm(temporary, { force: true });
      }
      return result;
    };
    const result = this.last.then(work, work);
    this.last = result.catch(() => {});
    return result;
  }

  async connection(id: string): Promise<Connection> {
    const found = id === DEMO.id ? DEMO : (await this.read()).connections.find((c) => c.id === id);
    if (!found) throw new HttpError(404, 'That AI connection no longer exists. Pick another model.');
    return found;
  }

  /** What the page may know: everything except the secrets themselves. */
  private forPage(connection: Connection): ConnectionInfo {
    const fields = this.providers.find((p) => p.info.id === connection.provider)?.info.fields ?? [];
    const pick = <T>(kind: 'secret' | 'url', value: (key: string) => T) =>
      Object.fromEntries(fields.filter((f) => f.kind === kind).map((f) => [f.key, value(f.key)]));
    return {
      id: connection.id, provider: connection.provider, label: connection.label, builtIn: connection === DEMO,
      config: pick('url', (key) => connection.config[key] ?? ''),
      secrets: pick('secret', (key) => !!connection.config[key]),
    };
  }

  async state(): Promise<AiState> {
    const { connections, jobs, lastWriter, matcher } = await this.read();
    return {
      providers: this.providers.map((p) => p.info).filter((p) => p.id !== DEMO.provider),
      connections: [...connections, DEMO].map((c) => this.forPage(c)),
      jobs: Object.fromEntries(SHARED_JOBS.map((job) => [job, jobs[job] ?? demoChoice(job)])),
      lastWriter,
      matcher,
    };
  }

  /** Adds a connection, or with an id changes one. Secrets left empty keep their old value. */
  saveConnection(input: unknown, id?: string): Promise<ConnectionInfo> {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    const { provider, label, config } = parsed.data;
    const { fields } = this.adapter(provider).info;
    if (fields.length === 0) throw new HttpError(400, 'That provider needs no connection.');
    return this.change((settings) => {
      const old = settings.connections.find((c) => c.id === id);
      if (id !== undefined && (!old || old.provider !== provider)) throw new HttpError(404, 'That AI connection no longer exists.');
      const next: Record<string, string> = {};
      for (const field of fields.filter((f) => f.kind === 'url')) next[field.key] = this.cleanUrl(config[field.key] ?? '', field.label, field.required);
      const moved = !!old && fields.some((f) => f.kind === 'url' && old.config[f.key] !== next[f.key]);
      for (const field of fields.filter((f) => f.kind === 'secret')) {
        const entered = (config[field.key] ?? '').trim();
        // A key belongs to one service. Never hand it to a new address without being told to.
        next[field.key] = entered || (moved ? '' : old?.config[field.key] ?? '');
        if (!next[field.key] && field.required) throw new HttpError(400, `${field.label} is missing.`);
        if (/[^\x21-\x7e]/.test(next[field.key])) throw new HttpError(400, `${field.label} has spaces or unusual characters in it. Copy it again.`);
        const plain = Object.values(next).find((v) => v.startsWith('http:') && !isNearby(new URL(v).hostname));
        if (next[field.key] && plain) throw new HttpError(400, 'That address is not secure, so your key could be read on the way. Use one that starts with https.');
      }
      const saved: Connection = { id: old?.id ?? randomUUID().slice(0, 8), provider, label, config: next };
      settings.connections = old ? settings.connections.map((c) => (c === old ? saved : c)) : [...settings.connections, saved];
      return this.forPage(saved);
    });
  }

  private cleanUrl(text: string, label: string, required: boolean): string {
    const url = text.trim().replace(/\/+$/, '');
    if (!url && !required) return '';
    if (!URL.canParse(url) || !/^https?:/.test(url) || /[?#@]/.test(url)) {
      throw new HttpError(400, `${label} must be a web address such as https://api.example.com/v1.`);
    }
    return url;
  }

  /** Cartoons that use the connection keep saying so, and ask for another model when it is needed. */
  removeConnection(id: string): Promise<object> {
    return this.change((settings) => {
      settings.connections = settings.connections.filter((c) => c.id !== id);
      for (const job of AI_JOBS) if (settings.jobs[job]?.connection === id) delete settings.jobs[job];
      if (settings.lastWriter?.connection === id) delete settings.lastWriter;
      if (settings.matcher?.connection === id) delete settings.matcher;
      return {};
    });
  }

  /** What the library is searched with by meaning, or null for words only. */
  chooseMatcher(choice: AiChoice | null): Promise<object> {
    return this.change((settings) => {
      if (choice) settings.matcher = choice; else delete settings.matcher;
      return {};
    });
  }

  async rememberWriter(input: unknown): Promise<object> {
    const choice = aiChoiceSchema.safeParse(input);
    if (!choice.success) throw new HttpError(400, 'Pick a connection and a model.');
    await this.connection(choice.data.connection);
    return this.change((settings) => {
      settings.lastWriter = choice.data;
      return {};
    });
  }
}
