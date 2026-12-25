/** Runs AI requests: finds the connection, checks the reply, and stores what comes back. */
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Findings } from '../src/ai/replies.ts';
import type { AiKind, AiResult, FreeLeft, ModelInfo, Price, UsageEntry, Used } from '../src/ai/types.ts';
import { priceOf } from '../src/ai/usage.ts';
import { AI_JOBS, aiChoiceSchema, JOB_KINDS, type AiChoice, type AiJob } from '../src/document/schema.ts';
import { newDrawing } from '../src/document/drawing.ts';
import { askDrawing } from './drawings.ts';
import { HttpError, ProviderError } from './errors.ts';
import { FreeLimits } from './freeLimits.ts';
import type { ProjectStore } from './projects.ts';
import type { Connection, EmbedRequest, ImageRequest, OnProgress, TextRequest } from './providers/types.ts';
import type { SettingsStore } from './settings.ts';
import type { UsageLog } from './usage.ts';

const MODELS_FRESH_MS = 10 * 60_000;

const runSchema = z.object({
  job: z.enum(AI_JOBS),
  choice: aiChoiceSchema,
  input: z.string().trim().min(1).max(12_000).optional(),
  aspectRatio: z.enum(['9:16', '16:9', '1:1']).optional(),
  reference: z.string().max(100).optional(),
  redo: z.boolean().optional(),
  /** The thing is needed without a background. Models that cannot leave it out are asked to paint this colour there instead. */
  cutout: z.string().regex(/^#[0-9a-f]{6}$/).optional(),
});

const STYLE = 'Flat, colourful 2D cartoon with bold dark outlines and simple shapes';
const SAMPLES = {
  researcher: 'In one short sentence, say something true about robots.',
  writer: 'Write one short, funny line for a cartoon character who has just built a robot.',
  director: 'In one short sentence, describe how a cartoon character should act when a robot surprises them.',
  translator: 'Translate into French: "Good morning, robot! Did you sleep well?"',
  voice: 'Hello! This is how I sound.',
  drawer: 'A small red car seen from the side.',
  illustrator: `A small red car seen from the side. ${STYLE}. Only the car, with nothing around it and no text.`,
  background: `An empty sunny park with a wide path in front. ${STYLE}. No people, no text.`,
};

const add = (a: Price, b: Price): Price => {
  if (a.usd === null || b.usd === null) return { usd: null };
  return { usd: a.usd + b.usd, ...(a.estimated || b.estimated ? { estimated: true } : {}) };
};

/** What a request is for, as the record of usage tells it. */
export interface Purpose { job: AiJob | 'library'; project?: UsageEntry['project']; /** Drawings asked for at once, when there are several. A part is drawn from two sides. */ made?: number }

/** Models like to wrap JSON in a code block or a sentence. */
function jsonIn(text: string): unknown {
  const from = text.search(/[{[]/);
  const to = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  return JSON.parse(from >= 0 && to > from ? text.slice(from, to + 1) : text);
}

export class Ai {
  private readonly models = new Map<string, { at: number; list: Promise<ModelInfo[]> }>();
  private readonly free = new FreeLimits();
  private readonly settings: SettingsStore;
  private readonly storeOf: (projectId: string) => ProjectStore;
  private readonly usage: UsageLog;

  constructor(settings: SettingsStore, storeOf: (projectId: string) => ProjectStore, usage: UsageLog) {
    this.settings = settings;
    this.storeOf = storeOf;
    this.usage = usage;
  }

  async test(id: string, signal: AbortSignal): Promise<{ message: string }> {
    const connection = await this.settings.connection(id);
    return { message: await this.settings.adapter(connection.provider).test(connection, signal) };
  }

  /** Remembered for a while; `forget` clears it after a connection changes. */
  async listModels(id: string, kind: AiKind): Promise<ModelInfo[]> {
    const connection = await this.settings.connection(id);
    const key = `${id}/${kind}`;
    const known = this.models.get(key);
    if (known && Date.now() - known.at < MODELS_FRESH_MS) return known.list;
    // Shared by everyone waiting for it, so one of them leaving does not cancel it.
    const list = this.settings.adapter(connection.provider).listModels(connection, kind, AbortSignal.timeout(60_000));
    this.models.set(key, { at: Date.now(), list });
    list.catch(() => this.models.delete(key));
    return list;
  }

  forget(id: string): void {
    for (const key of this.models.keys()) if (key.startsWith(`${id}/`)) this.models.delete(key);
    this.free.forget(id);
  }

  async freeLeft(id: string, fresh: boolean): Promise<{ left: FreeLeft | null }> {
    const connection = await this.settings.connection(id);
    return { left: await this.free.left(connection, this.settings.adapter(connection.provider), fresh) };
  }

  async sendAnyway(id: string): Promise<object> {
    this.free.ignore((await this.settings.connection(id)).id);
    return {};
  }

  private async open(choice: AiChoice, kind: AiKind) {
    const connection = await this.settings.connection(choice.connection);
    // Knowing more about the model helps, but a service that lists nothing still works.
    const info = (await this.listModels(choice.connection, kind).catch((): ModelInfo[] => [])).find((m) => m.id === choice.model);
    return { connection, adapter: this.settings.adapter(connection.provider), info };
  }

  /** Sends one request that may cost something, and notes what it used even if nothing useful came back. A free one waits its turn. */
  private async metered<T extends { used: Used }>(
    { connection, info }: { connection: Connection; info?: ModelInfo }, model: string, { job, project, made }: Purpose, signal: AbortSignal, send: () => Promise<T>, patient = false,
  ): Promise<T & { price: Price }> {
    await this.free.allow(connection, this.settings.adapter(connection.provider), model, signal, patient);
    const from = Date.now();
    const note = async ({ usd, ...used }: Used, ended?: UsageEntry['ended']) => {
      const price = priceOf({ usd, ...used }, info);
      // The demo is not a service, so there is nothing to keep track of.
      if (connection.provider !== 'demo') await this.usage.add({ at: new Date().toISOString(), job, service: connection.label, model, project, ...price, used, ended, ...(made && made > 1 ? { made } : {}), ms: Date.now() - from });
      return price;
    };
    try {
      const result = await send();
      return { ...result, price: await note(result.used) };
    } catch (error) {
      if (error instanceof ProviderError && error.providerStatus === 429) this.free.forget(connection.id);
      if (error instanceof HttpError && error.used) await note(error.used, signal.aborted ? 'cancelled' : 'failed');
      throw error;
    }
  }

  /**
   * Asks for JSON of a given shape. Whatever the model claims to support, its
   * reply is checked, and it gets one chance to correct a reply that does not fit.
   */
  async structured<T>(
    choice: AiChoice, ask: { name: string; system: string; prompt: string; schema: z.ZodType<T> }, purpose: Purpose, signal: AbortSignal, onProgress?: OnProgress,
  ): Promise<{ value: T } & Price> {
    const opened = await this.open(choice, 'text');
    const { connection, adapter, info } = opened;
    const think = choice.think === 'less' ? info?.thinksLess : undefined;
    let tell = onProgress;
    let sent = 0;
    const generate = (request: Omit<TextRequest, 'model'>) =>
      this.metered(opened, choice.model, purpose, signal, () => adapter.generateText(connection, { model: choice.model, ...(think ? { think } : {}), ...request }, signal, tell), (sent += 1) > 1);
    const { $schema: _, ...schema } = z.toJSONSchema(ask.schema) as Record<string, unknown>;
    const user = { role: 'user' as const, content: ask.prompt };
    const spelledOut: TextRequest['messages'] = [
      { role: 'system', content: `${ask.system}\n\nReply with only JSON that matches this JSON schema, with nothing before or after it:\n${JSON.stringify(schema)}` },
      user,
    ];
    let enforced = info?.structured !== false;
    const send = async (extra: TextRequest['messages']) => {
      if (enforced) {
        try {
          return await generate({ messages: [{ role: 'system', content: ask.system }, user, ...extra], schema: { name: ask.name, schema } });
        } catch (error) {
          // The model or its host may not accept schemas. Describing it in words works everywhere.
          if (!(error instanceof ProviderError) || ![400, 404, 422].includes(error.providerStatus)) throw error;
          enforced = false;
        }
      }
      return generate({ messages: [...spelledOut, ...extra] });
    };
    const check = (text: string): { value: T } | { problem: string } => {
      let data: unknown;
      try {
        data = jsonIn(text);
      } catch {
        return { problem: 'It is not valid JSON.' };
      }
      const result = ask.schema.safeParse(data);
      if (result.success) return { value: result.data };
      return { problem: result.error.issues.slice(0, 10).map((i) => `${i.path.join('.') || 'top level'}: ${i.message}`).join('\n') };
    };

    const first = await send([]);
    const checked = check(first.text);
    if ('value' in checked) return { value: checked.value, ...first.price };
    if (onProgress) tell = (progress) => onProgress({ ...progress, again: true });
    const second = await send([
      { role: 'assistant', content: first.text },
      { role: 'user', content: `That reply does not fit:\n${checked.problem}\n\nReply again with only the corrected JSON.` },
    ]);
    const repaired = check(second.text);
    if ('value' in repaired) return { value: repaired.value, ...add(first.price, second.price) };
    throw new HttpError(502, `${choice.model} did not answer in the form the studio needs, even after a second try. Try another model.`);
  }

  /** Searches the web. Not every service can. */
  async search(choice: AiChoice, { system, prompt }: { system: string; prompt: string }, purpose: Purpose, signal: AbortSignal): Promise<{ value: Findings } & Price> {
    const opened = await this.open(choice, 'text');
    const { connection, adapter, info } = opened;
    if (!adapter.search) throw new HttpError(400, `${connection.label} cannot search the web in this studio. Use your notes, or a model from a service that can.`);
    if (info?.search === false) throw new HttpError(400, `${info.name} cannot use web search. Pick another model for research.`);
    const { price, text, sources } = await this.metered(opened, choice.model, purpose, signal, () =>
      adapter.search!(connection, { model: choice.model, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }, signal));
    return { value: { text: text.slice(0, 60_000), sources }, ...price };
  }

  /** Numbers to compare texts by. */
  async embed({ connection: id, model }: AiChoice, texts: EmbedRequest['texts'], query: boolean, signal: AbortSignal): Promise<number[][]> {
    const connection = await this.settings.connection(id);
    const adapter = this.settings.adapter(connection.provider);
    if (!adapter.embed) throw new HttpError(400, `${connection.label} cannot search by meaning.`);
    return (await this.metered({ connection }, model, { job: 'library' }, signal, () => adapter.embed!(connection, { model, texts, query }, signal))).vectors;
  }

  /** Carries out one job. With a project, sound and pictures are saved to it before anything else can go wrong. */
  async run(body: unknown, signal: AbortSignal, projectId?: string): Promise<AiResult> {
    const parsed = runSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    const { job, choice, aspectRatio = job === 'illustrator' ? '1:1' : '9:16' } = parsed.data;
    const input = parsed.data.input ?? SAMPLES[job];
    // Drawings are part of the project file itself; the page asks for those as story work.
    if (job === 'drawer' && projectId !== undefined) throw new HttpError(400, 'Drawings are not kept as files.');
    const purpose: Purpose = { job, project: projectId === undefined ? undefined : { id: projectId, name: (await this.storeOf(projectId).load(projectId)).name } };
    const store = async (type: string, data: Buffer) => (projectId === undefined
      ? { type, data: data.toString('base64') }
      : { type, file: (await this.storeOf(projectId).addAsset(projectId, type, data)).file });

    const kind = JOB_KINDS[job];
    if (job === 'drawer') {
      const { value, ...price } = await this.structured(choice, { name: 'drawing', ...askDrawing({ name: 'Sample', about: input, view: 'side', style: STYLE }) }, purpose, signal);
      const made = newDrawing(value);
      if ('problems' in made) throw new Error('A drawing passed its checks and then failed them.');
      return { kind: 'drawing', drawing: made.drawing, ...price };
    }
    if (kind === 'text') {
      const { value, ...price } = await this.structured(choice, {
        name: 'reply', system: 'You help make short cartoons.', prompt: input, schema: z.object({ line: z.string().min(1) }),
      }, purpose, signal);
      return { kind, text: value.line, ...price };
    }
    const opened = await this.open(choice, kind);
    const { connection, adapter, info } = opened;
    if (kind === 'speech') {
      const { audio, type, words, price } = await this.metered(opened, choice.model, purpose, signal, () =>
        adapter.generateSpeech(connection, { model: choice.model, voice: choice.voice, text: input, info }, signal));
      return { kind, words, ...price, ...await store(type, audio) };
    }
    const { reference, redo, cutout } = parsed.data;
    const transparent = job === 'illustrator' && info?.transparent === true;
    const plain = cutout && !transparent
      ? `\n\nThe whole background is one flat, even colour, exactly ${cutout}: no ground, shadow, glow, gradient or frame. That colour appears nowhere in the thing itself. The thing is complete, with some of the background on every side.` : '';
    const wanted = `${input}${plain}`;
    const earlier = reference && projectId !== undefined && info?.references ? await this.storeOf(projectId).asset(projectId, reference) : null;
    const request: ImageRequest = {
      model: choice.model,
      aspectRatio,
      info,
      transparent,
      ...(earlier ? {
        prompt: `${wanted}\n\n${redo ? 'The attached picture is the earlier try. Paint it again with what has to be different, and keep everything else about it as it is.'
          : 'The attached picture is from the same cartoon. Match its drawing style, outlines and colours exactly, but paint only what is described above, not what is in that picture.'}`,
        references: [{ type: earlier.type, data: await readFile(earlier.path) }],
      } : { prompt: wanted }),
    };
    const { image, type, price } = await this.metered(opened, choice.model, purpose, signal, () => adapter.generateImage(connection, request, signal));
    return { kind, ...price, ...await store(type, image) };
  }
}
