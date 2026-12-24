/** Runs AI requests: finds the connection, checks the reply, and stores what comes back. */
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { AiKind, AiResult, ModelInfo } from '../src/ai/types.ts';
import { AI_JOBS, aiChoiceSchema, JOB_KINDS, type AiChoice } from '../src/document/schema.ts';
import { HttpError, ProviderError } from './errors.ts';
import type { ProjectStore } from './projects.ts';
import type { TextRequest } from './providers/types.ts';
import type { SettingsStore } from './settings.ts';

const MODELS_FRESH_MS = 10 * 60_000;

const runSchema = z.object({
  job: z.enum(AI_JOBS),
  choice: aiChoiceSchema,
  input: z.string().trim().min(1).max(4000).optional(),
  aspectRatio: z.enum(['9:16', '16:9', '1:1']).optional(),
  reference: z.string().max(100).optional(),
});

const SAMPLES = {
  writer: 'Write one short, funny line for a cartoon character who has just built a robot.',
  director: 'In one short sentence, describe how a cartoon character should act when a robot surprises them.',
  translator: 'Translate into French: "Good morning, robot! Did you sleep well?"',
  voice: 'Hello! This is how I sound.',
  drawer: 'A small red car seen from the side.',
  illustrator: 'A small red car seen from the side. Flat, colourful 2D cartoon with bold dark outlines and simple shapes. Only the car, with nothing around it and no text.',
  background: 'An empty sunny park with a wide path in front. Flat, colourful 2D cartoon with bold dark outlines and simple shapes. No people, no text.',
};

/** A finished drawing, and nothing in it that could act or fetch something. It is only ever shown as a picture, which cannot do either. */
const isDrawing = (svg: string) => /^\s*<svg[\s>][\s\S]*<\/svg>\s*$/.test(svg) && !/<(script|foreignObject|iframe|image)\b|\son\w+\s*=|https?:(?!\/\/www\.w3\.org\/)/i.test(svg);
const drawingReply = z.object({ svg: z.string().max(200_000).refine(isDrawing, 'Must be one complete <svg> element with only shapes in it') });
const DRAWING = `You draw things for a flat, colourful 2D cartoon with bold dark outlines, as SVG.
Answer with one <svg> element that has xmlns="http://www.w3.org/2000/svg" and a viewBox that fits the drawing closely. Leave the background see-through.
Use only shapes, paths, groups and gradients. No text, scripts, style sheets, links or embedded pictures. Outlines are about 1.5% of the drawing's height.
Draw it from the side, complete, and recognisable at a small size.`;

const add = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

/** Models like to wrap JSON in a code block or a sentence. */
function jsonIn(text: string): unknown {
  const from = text.search(/[{[]/);
  const to = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  return JSON.parse(from >= 0 && to > from ? text.slice(from, to + 1) : text);
}

export class Ai {
  private readonly models = new Map<string, { at: number; list: Promise<ModelInfo[]> }>();
  private readonly settings: SettingsStore;
  private readonly projects: ProjectStore;

  constructor(settings: SettingsStore, projects: ProjectStore) {
    this.settings = settings;
    this.projects = projects;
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
  }

  private async open(choice: AiChoice, kind: AiKind) {
    const connection = await this.settings.connection(choice.connection);
    // Knowing more about the model helps, but a service that lists nothing still works.
    const info = (await this.listModels(choice.connection, kind).catch((): ModelInfo[] => [])).find((m) => m.id === choice.model);
    return { connection, adapter: this.settings.adapter(connection.provider), info };
  }

  /**
   * Asks for JSON of a given shape. Whatever the model claims to support, its
   * reply is checked, and it gets one chance to correct a reply that does not fit.
   */
  async structured<T>(
    choice: AiChoice, ask: { name: string; system: string; prompt: string; schema: z.ZodType<T> }, signal: AbortSignal,
  ): Promise<{ value: T; usd: number | null }> {
    const { connection, adapter, info } = await this.open(choice, 'text');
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
          return await adapter.generateText(connection, {
            model: choice.model, messages: [{ role: 'system', content: ask.system }, user, ...extra], schema: { name: ask.name, schema },
          }, signal);
        } catch (error) {
          // The model or its host may not accept schemas. Describing it in words works everywhere.
          if (!(error instanceof ProviderError) || ![400, 404, 422].includes(error.providerStatus)) throw error;
          enforced = false;
        }
      }
      return adapter.generateText(connection, { model: choice.model, messages: [...spelledOut, ...extra] }, signal);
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
    if ('value' in checked) return { value: checked.value, usd: first.usd };
    const second = await send([
      { role: 'assistant', content: first.text },
      { role: 'user', content: `That reply does not fit:\n${checked.problem}\n\nReply again with only the corrected JSON.` },
    ]);
    const repaired = check(second.text);
    if ('value' in repaired) return { value: repaired.value, usd: add(first.usd, second.usd) };
    throw new HttpError(502, `${choice.model} did not answer in the form the studio needs, even after a second try. Try another model.`);
  }

  /** Carries out one job. With a project, sound and pictures are saved to it before anything else can go wrong. */
  async run(body: unknown, signal: AbortSignal, projectId?: string): Promise<AiResult> {
    const parsed = runSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    const { job, choice, aspectRatio = job === 'illustrator' ? '1:1' : '9:16' } = parsed.data;
    const input = parsed.data.input ?? SAMPLES[job];
    if (job === 'drawer' && projectId !== undefined) throw new HttpError(400, 'Drawings can only be tried out for now.');
    if (projectId !== undefined) await this.projects.load(projectId);
    const store = async (type: string, data: Buffer) => (projectId === undefined
      ? { type, data: data.toString('base64') }
      : { type, file: (await this.projects.addAsset(projectId, type, data)).file });

    const kind = JOB_KINDS[job];
    if (job === 'drawer') {
      const { value, usd } = await this.structured(choice, { name: 'drawing', system: DRAWING, prompt: input, schema: drawingReply }, signal);
      // Without this a browser does not take it for a picture.
      const svg = /<svg[^>]*\sxmlns=/.test(value.svg) ? value.svg : value.svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      return { kind: 'image', type: 'image/svg+xml', data: Buffer.from(svg).toString('base64'), usd };
    }
    if (kind === 'text') {
      const { value, usd } = await this.structured(choice, {
        name: 'reply', system: 'You help make short cartoons.', prompt: input, schema: z.object({ line: z.string().min(1) }),
      }, signal);
      return { kind, text: value.line, usd };
    }
    const { connection, adapter, info } = await this.open(choice, kind);
    if (kind === 'speech') {
      const { audio, type, words, usd } = await adapter.generateSpeech(connection, { model: choice.model, voice: choice.voice, text: input, info }, signal);
      return { kind, words, usd, ...await store(type, audio) };
    }
    const { reference } = parsed.data;
    const earlier = reference && projectId !== undefined && info?.references ? await this.projects.asset(projectId, reference) : null;
    const { image, type, usd } = await adapter.generateImage(connection, {
      model: choice.model,
      aspectRatio,
      info,
      transparent: job === 'illustrator' && info?.transparent === true,
      ...(earlier ? {
        prompt: `${input}\n\nThe attached picture is from the same cartoon. Match its drawing style and colours exactly, but paint the new place described above.`,
        references: [{ type: earlier.type, data: await readFile(earlier.path) }],
      } : { prompt: input }),
    }, signal);
    return { kind, usd, ...await store(type, image) };
  }
}
